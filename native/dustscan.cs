// dustscan.cs - native, multi-threaded scan engine for Dustbiner.
// Compiled with the csc.exe of the .NET Framework 4.x that ships with Windows (C# 5, /unsafe).
//
// Reads folders in large blocks with NtQueryDirectoryFile: size, allocated space,
// attributes and FileId arrive together with the name, without one stat call per file.
//
// Usage: dustscan.exe <folder> [threads]
// Output on stdout (UTF-8, one line per record, TAB-separated fields):
//   P  files dirs bytes errors currentPath          progress (every ~100 ms)
//   B  bytes path                                   new "giant" found during the scan
//   H  files dirs bytes logical errors links ms threshold   final summary
//   D  id parent files bytes logical smallCount smallBytes flags name
//   F  dirId bytes size mtimeMs attrs name          retained files (>= threshold)
//   X  ext count bytes                              per-extension statistics
//   E                                               end
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

static class Native
{
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern SafeFileHandle CreateFileW(string name, uint access, uint share, IntPtr sec,
        uint disposition, uint flags, IntPtr template);

    [StructLayout(LayoutKind.Sequential)]
    public struct IO_STATUS_BLOCK { public IntPtr Status; public IntPtr Information; }

    [DllImport("ntdll.dll")]
    public static extern int NtQueryDirectoryFile(SafeFileHandle handle, IntPtr evt, IntPtr apc, IntPtr apcCtx,
        out IO_STATUS_BLOCK iosb, IntPtr buffer, uint length, int infoClass,
        [MarshalAs(UnmanagedType.U1)] bool single, IntPtr fileName,
        [MarshalAs(UnmanagedType.U1)] bool restart);

    [StructLayout(LayoutKind.Sequential)]
    public struct SHQUERYRBINFO { public int cbSize; public long i64Size; public long i64NumItems; }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern int SHQueryRecycleBinW(string rootPath, ref SHQUERYRBINFO info);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    public static extern int SHEmptyRecycleBinW(IntPtr hwnd, string rootPath, uint flags);
}

struct FileRec
{
    public string Name;
    public long Bytes;   // space used on disk (AllocationSize)
    public long Size;    // logical size (EndOfFile)
    public long MTime;   // Unix time in ms
    public uint Attrs;
}

sealed class DirNode
{
    public int Id, Parent;
    public string Name, Path;
    public int Files, SmallCount, Flags;
    public long Bytes, Logical, SmallBytes;
    public List<FileRec> Kept;
}

static class Program
{
    const uint FILE_LIST_DIRECTORY = 0x0001;
    const uint SHARE_ALL = 0x7;
    const uint OPEN_EXISTING = 3;
    const uint FILE_FLAG_BACKUP_SEMANTICS = 0x02000000;
    const uint ATTR_DIRECTORY = 0x10;
    const uint ATTR_REPARSE = 0x400;
    const int STATUS_NO_MORE_FILES = unchecked((int)0x80000006);
    const int STATUS_NO_SUCH_FILE = unchecked((int)0xC000000F);
    const int STATUS_INVALID_INFO_CLASS = unchecked((int)0xC0000003);
    const int STATUS_INVALID_PARAMETER = unchecked((int)0xC000000D);
    const int STATUS_NOT_SUPPORTED = unchecked((int)0xC00000BB);
    const int BUF_SIZE = 256 * 1024;
    const int MAX_OUT_FILES = 300000;
    const int LIVE_TOP = 10;

    static volatile int infoClass = 38; // FileIdFullDirectoryInformation, falls back to 2 (FileFullDirectoryInformation)

    static readonly Stack<DirNode> stack = new Stack<DirNode>();
    static readonly object qLock = new object();
    static int active;

    static readonly List<DirNode> allDirs = new List<DirNode>();
    static readonly object dirsLock = new object();
    static int nextId;

    static long totalFiles, totalDirs, totalBytes, totalLogical, totalErrors, totalLinks, keptCount;
    static long retainMin; // adaptive threshold that keeps memory in check
    static volatile string currentPath = "";

    // hard link dedup (the same FileId is counted only once)
    const int STRIPES = 64;
    static readonly HashSet<long>[] seen = new HashSet<long>[STRIPES];

    // giants found in real time
    static readonly object liveLock = new object();
    static readonly List<long> liveTop = new List<long>();
    static long liveThreshold;

    static readonly Dictionary<string, long[]> extStats = new Dictionary<string, long[]>(StringComparer.Ordinal);
    static readonly object extLock = new object();

    static StreamWriter output;
    static readonly object outLock = new object();

    static int Main(string[] args)
    {
        if (args.Length < 1) { Console.Error.WriteLine("usage: dustscan <folder> [threads] | --recycle-info | --recycle-empty"); return 2; }
        // if the reader closes the pipe (scan cancelled), exit quietly
        AppDomain.CurrentDomain.UnhandledException += (s, e) => Environment.Exit(3);

        if (args[0] == "--recycle-info")
        {
            var info = new Native.SHQUERYRBINFO { cbSize = Marshal.SizeOf(typeof(Native.SHQUERYRBINFO)) };
            int hr = Native.SHQueryRecycleBinW(null, ref info);
            Console.Out.Write(hr == 0 ? "R\t" + info.i64Size + "\t" + info.i64NumItems + "\n" : "ERR\t" + hr + "\n");
            return hr == 0 ? 0 : 1;
        }
        if (args[0] == "--recycle-empty")
        {
            // SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND (Dustbiner asks for confirmation itself)
            int hr = Native.SHEmptyRecycleBinW(IntPtr.Zero, null, 0x1 | 0x2 | 0x4);
            Console.Out.Write(hr == 0 || hr == unchecked((int)0x8000FFFF) ? "OK\n" : "ERR\t" + hr + "\n");
            return 0;
        }

        string root = args[0];
        if (root.Length == 2 && root[1] == ':') root += "\\";
        int threads = args.Length > 1 ? int.Parse(args[1]) : Math.Min(Math.Max(Environment.ProcessorCount, 4), 16);

        output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false), 1 << 16);
        output.AutoFlush = false;
        for (int i = 0; i < STRIPES; i++) seen[i] = new HashSet<long>();

        var sw = System.Diagnostics.Stopwatch.StartNew();
        var rootNode = new DirNode { Id = 0, Parent = -1, Name = root, Path = root };
        allDirs.Add(rootNode);
        nextId = 0;
        totalDirs = 1;
        stack.Push(rootNode);

        var timer = new Timer(_ => Progress(), null, 100, 100);
        var workers = new Thread[threads];
        for (int i = 0; i < threads; i++)
        {
            workers[i] = new Thread(Worker, 256 * 1024) { IsBackground = true };
            workers[i].Start();
        }
        foreach (var t in workers) t.Join();
        timer.Dispose();
        Progress();

        long threshold = ChooseThreshold();
        lock (outLock)
        {
            var o = output;
            o.Write("H\t"); o.Write(totalFiles); o.Write('\t'); o.Write(totalDirs); o.Write('\t');
            o.Write(totalBytes); o.Write('\t'); o.Write(totalLogical); o.Write('\t'); o.Write(totalErrors); o.Write('\t');
            o.Write(totalLinks); o.Write('\t'); o.Write(sw.ElapsedMilliseconds); o.Write('\t'); o.Write(threshold); o.Write('\n');

            allDirs.Sort((a, b) => a.Id.CompareTo(b.Id));
            foreach (var d in allDirs)
            {
                long smallCount = d.SmallCount, smallBytes = d.SmallBytes;
                if (d.Kept != null)
                    foreach (var f in d.Kept)
                        if (f.Bytes < threshold) { smallCount++; smallBytes += f.Bytes; }
                o.Write("D\t"); o.Write(d.Id); o.Write('\t'); o.Write(d.Parent); o.Write('\t');
                o.Write(d.Files); o.Write('\t'); o.Write(d.Bytes); o.Write('\t'); o.Write(d.Logical); o.Write('\t');
                o.Write(smallCount); o.Write('\t'); o.Write(smallBytes); o.Write('\t'); o.Write(d.Flags); o.Write('\t');
                o.Write(d.Name); o.Write('\n');
            }
            foreach (var d in allDirs)
            {
                if (d.Kept == null) continue;
                foreach (var f in d.Kept)
                {
                    if (f.Bytes < threshold) continue;
                    o.Write("F\t"); o.Write(d.Id); o.Write('\t'); o.Write(f.Bytes); o.Write('\t'); o.Write(f.Size); o.Write('\t');
                    o.Write(f.MTime); o.Write('\t'); o.Write(f.Attrs); o.Write('\t'); o.Write(f.Name); o.Write('\n');
                }
            }
            foreach (var kv in extStats)
            {
                o.Write("X\t"); o.Write(kv.Key); o.Write('\t'); o.Write(kv.Value[0]); o.Write('\t'); o.Write(kv.Value[1]); o.Write('\n');
            }
            o.Write("E\n");
            o.Flush();
        }
        return 0;
    }

    // Chooses the minimum size of the files to send: all of them if they are few, otherwise the biggest ones.
    static long ChooseThreshold()
    {
        long floor = Interlocked.Read(ref retainMin);
        var hist = new long[64];
        long count = 0;
        foreach (var d in allDirs)
        {
            if (d.Kept == null) continue;
            foreach (var f in d.Kept)
            {
                if (f.Bytes < floor) continue;
                int b = f.Bytes <= 0 ? 0 : 64 - LeadingZeros((ulong)f.Bytes);
                hist[b]++; count++;
            }
        }
        if (count <= MAX_OUT_FILES) return floor;
        long acc = 0;
        for (int b = 63; b >= 1; b--)
        {
            acc += hist[b];
            if (acc > MAX_OUT_FILES) return Math.Max(floor, 1L << b);
        }
        return floor;
    }

    static int LeadingZeros(ulong x)
    {
        int n = 0;
        if (x == 0) return 64;
        while ((x & 0x8000000000000000UL) == 0) { n++; x <<= 1; }
        return n;
    }

    static void Progress()
    {
        string p = currentPath;
        lock (outLock)
        {
            output.Write("P\t"); output.Write(Interlocked.Read(ref totalFiles)); output.Write('\t');
            output.Write(Interlocked.Read(ref totalDirs)); output.Write('\t');
            output.Write(Interlocked.Read(ref totalBytes)); output.Write('\t');
            output.Write(Interlocked.Read(ref totalErrors)); output.Write('\t');
            output.Write(p); output.Write('\n');
            output.Flush();
        }
    }

    static void Worker()
    {
        IntPtr buf = Marshal.AllocHGlobal(BUF_SIZE);
        var children = new List<DirNode>(64);
        var localExt = new Dictionary<string, long[]>(StringComparer.Ordinal);
        try
        {
            while (true)
            {
                DirNode d;
                lock (qLock)
                {
                    while (stack.Count == 0)
                    {
                        if (active == 0) { Monitor.PulseAll(qLock); goto done; }
                        Monitor.Wait(qLock);
                    }
                    d = stack.Pop();
                    active++;
                }
                children.Clear();
                try { ScanDir(d, buf, children, localExt); }
                catch (Exception) { d.Flags |= 4; Interlocked.Increment(ref totalErrors); }
                d.Path = null;
                if (children.Count > 0)
                {
                    lock (dirsLock) allDirs.AddRange(children);
                }
                lock (qLock)
                {
                    for (int i = children.Count - 1; i >= 0; i--) stack.Push(children[i]);
                    active--;
                    Monitor.PulseAll(qLock);
                }
            }
        done:;
        }
        finally
        {
            Marshal.FreeHGlobal(buf);
            lock (extLock)
            {
                foreach (var kv in localExt)
                {
                    long[] v;
                    if (!extStats.TryGetValue(kv.Key, out v)) extStats[kv.Key] = kv.Value;
                    else { v[0] += kv.Value[0]; v[1] += kv.Value[1]; }
                }
            }
        }
    }

    static string LongPath(string p)
    {
        if (p.StartsWith(@"\\?\")) return p;
        if (p.StartsWith(@"\\")) return @"\\?\UNC\" + p.Substring(2);
        return @"\\?\" + p;
    }

    static unsafe void ScanDir(DirNode d, IntPtr buf, List<DirNode> children, Dictionary<string, long[]> localExt)
    {
        currentPath = d.Path;
        using (SafeFileHandle h = Native.CreateFileW(LongPath(d.Path), FILE_LIST_DIRECTORY, SHARE_ALL, IntPtr.Zero,
                   OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, IntPtr.Zero))
        {
            if (h.IsInvalid) { d.Flags |= 1; Interlocked.Increment(ref totalErrors); return; }
            string prefix = d.Path.EndsWith("\\") ? d.Path : d.Path + "\\";
            long dirFiles = 0, dirBytes = 0, dirLogical = 0, links = 0;
            while (true)
            {
                Native.IO_STATUS_BLOCK iosb;
                int cls = infoClass;
                int st = Native.NtQueryDirectoryFile(h, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, out iosb, buf,
                    (uint)BUF_SIZE, cls, false, IntPtr.Zero, false);
                if (st == STATUS_NO_MORE_FILES || st == STATUS_NO_SUCH_FILE) break;
                if (cls == 38 && (st == STATUS_INVALID_INFO_CLASS || st == STATUS_INVALID_PARAMETER || st == STATUS_NOT_SUPPORTED))
                {
                    infoClass = 2;
                    continue;
                }
                if (st < 0) { d.Flags |= 4; Interlocked.Increment(ref totalErrors); break; }

                byte* p = (byte*)buf;
                int nameOff = cls == 38 ? 80 : 68;
                while (true)
                {
                    uint next = *(uint*)p;
                    long writeTime = *(long*)(p + 24);
                    long eof = *(long*)(p + 40);
                    long alloc = *(long*)(p + 48);
                    uint attrs = *(uint*)(p + 56);
                    int nameLen = *(int*)(p + 60) / 2;
                    uint tag = *(uint*)(p + 64);
                    long fileId = cls == 38 ? *(long*)(p + 72) : 0;
                    char* nm = (char*)(p + nameOff);

                    bool dot = (nameLen == 1 && nm[0] == '.') || (nameLen == 2 && nm[0] == '.' && nm[1] == '.');
                    if (!dot)
                    {
                        bool surrogate = (attrs & ATTR_REPARSE) != 0 && (tag & 0x20000000) != 0; // symlink / junction
                        if ((attrs & ATTR_DIRECTORY) != 0)
                        {
                            if (surrogate) links++;
                            else
                            {
                                string name = new string(nm, 0, nameLen);
                                var c = new DirNode
                                {
                                    Id = Interlocked.Increment(ref nextId),
                                    Parent = d.Id,
                                    Name = name,
                                    Path = prefix + name,
                                    Flags = (attrs & ATTR_REPARSE) != 0 ? 2 : 0
                                };
                                children.Add(c);
                            }
                        }
                        else if (surrogate) links++;
                        else
                        {
                            if (fileId != 0)
                            {
                                var set = seen[(int)((ulong)fileId % STRIPES)];
                                bool fresh;
                                lock (set) fresh = set.Add(fileId);
                                if (!fresh) { alloc = 0; eof = 0; } // hard link already counted elsewhere
                            }
                            string name = new string(nm, 0, nameLen);
                            dirFiles++; dirBytes += alloc; dirLogical += eof;

                            // per-extension statistics
                            int dotIdx = name.LastIndexOf('.');
                            string ext = (dotIdx > 0 && name.Length - dotIdx - 1 <= 12) ? name.Substring(dotIdx + 1).ToLowerInvariant() : "";
                            long[] ev;
                            if (!localExt.TryGetValue(ext, out ev)) { ev = new long[2]; localExt[ext] = ev; }
                            ev[0]++; ev[1] += alloc;

                            long mtime = writeTime > 116444736000000000L ? (writeTime - 116444736000000000L) / 10000 : 0;
                            if (alloc >= Interlocked.Read(ref retainMin))
                            {
                                if (d.Kept == null) d.Kept = new List<FileRec>();
                                d.Kept.Add(new FileRec { Name = name, Bytes = alloc, Size = eof, MTime = mtime, Attrs = attrs });
                                long k = Interlocked.Increment(ref keptCount);
                                if (k == 700000) Interlocked.Exchange(ref retainMin, 64 * 1024);
                                else if (k == 1400000) Interlocked.Exchange(ref retainMin, 1024 * 1024);
                            }
                            else { d.SmallCount++; d.SmallBytes += alloc; }

                            if (alloc > Volatile.Read(ref liveThreshold)) Live(alloc, prefix + name);
                        }
                    }
                    if (next == 0) break;
                    p += next;
                }
            }
            d.Files = (int)dirFiles; d.Bytes = dirBytes; d.Logical = dirLogical;
            Interlocked.Add(ref totalFiles, dirFiles);
            Interlocked.Add(ref totalBytes, dirBytes);
            Interlocked.Add(ref totalLogical, dirLogical);
            Interlocked.Add(ref totalDirs, children.Count);
            if (links > 0) Interlocked.Add(ref totalLinks, links);
        }
    }

    static void Live(long bytes, string path)
    {
        lock (liveLock)
        {
            if (bytes <= liveThreshold) return;
            liveTop.Add(bytes);
            liveTop.Sort((a, b) => b.CompareTo(a));
            if (liveTop.Count > LIVE_TOP) liveTop.RemoveAt(liveTop.Count - 1);
            if (liveTop.Count == LIVE_TOP) liveThreshold = liveTop[LIVE_TOP - 1];
        }
        lock (outLock)
        {
            output.Write("B\t"); output.Write(bytes); output.Write('\t'); output.Write(path); output.Write('\n');
        }
    }
}
