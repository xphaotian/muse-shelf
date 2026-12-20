using System;
using System.Diagnostics;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Runtime.InteropServices;
using System.Security;

// The named event owns the single-instance decision. This optional, session-only
// hint just lets the second process grant foreground focus to the first one.
internal static class DesktopSession {
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int pid);

    static string HintName(string instance) { return @"Local\"+instance+"-foreground"; }

    internal static MemoryMappedFile Publish(string instance) {
        MemoryMappedFile map = null;
        try {
            map = MemoryMappedFile.CreateNew(HintName(instance), sizeof(int));
            using (var view = map.CreateViewAccessor())
            using (var process = Process.GetCurrentProcess()) view.Write(0, process.Id);
            return map;
        } catch (IOException) {
        } catch (UnauthorizedAccessException) {
        } catch (SecurityException) {}
        if (map != null) map.Dispose();
        return null;
    }

    internal static void GrantFocus(string instance) {
        try {
            using (var map = MemoryMappedFile.OpenExisting(HintName(instance), MemoryMappedFileRights.Read))
            using (var view = map.CreateViewAccessor(0, sizeof(int), MemoryMappedFileAccess.Read)) {
                int id = view.ReadInt32(0);
                if (id > 0) AllowSetForegroundWindow(id);
            }
        } catch (IOException) {
        } catch (UnauthorizedAccessException) {
        } catch (SecurityException) {}
    }

    // Probe only a new, randomly named file, never a previous user's profile
    // or a browser database. Do not use a shared or disposable temp profile.
    static bool Writable(string path) {
        try {
            string web = Path.Combine(path, "WebView");
            Directory.CreateDirectory(web);
            using (new FileStream(Path.Combine(web, Guid.NewGuid().ToString("N")+".tmp"),
                    FileMode.CreateNew, FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose)) {}
            return true;
        } catch (IOException) { return false; }
          catch (UnauthorizedAccessException) { return false; }
          catch (SecurityException) { return false; }
    }

    internal static string Profile(string preferred, string product, int port, out bool recovery) {
        string home = Environment.GetEnvironmentVariable("MUSE_DESKTOP_HOME");
        bool custom = !String.IsNullOrWhiteSpace(home);
        if (custom) preferred = Path.Combine(Path.GetFullPath(home), product, port.ToString());
        recovery = false;
        if (Path.IsPathRooted(preferred) && Writable(preferred)) return preferred;

        string user = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        string backup = custom ? Path.Combine(Path.GetFullPath(home), "Recovery")
                               : Path.Combine(user, ".muse-desktop");
        string alternate = Path.Combine(backup, product, port.ToString());
        if (Path.IsPathRooted(alternate) && Writable(alternate)) {
            recovery = true;
            return alternate;
        }
        throw new IOException("无法写入桌面配置目录：\n"+preferred+"\n备用目录：\n"+alternate+
            "\n\n请将 MUSE_DESKTOP_HOME 指向自己的可写文件夹后重试。无需删除馆藏或旧配置。");
    }
}
