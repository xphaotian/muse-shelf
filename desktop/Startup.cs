using System;
using System.Text.RegularExpressions;

enum StartAction { Ignore, Ready, Retry, Recover }

// One active top-level document, at most one automatic retry. A cancelled or
// late completion from an old navigation must not close a newer one.
sealed class InitialLoad {
    public int Attempt {get;private set;}
    public bool Terminal {get;private set;}
    int serial;
    ulong? active;
    bool waiting;
    public int Serial {get{return serial;}}
    public bool Waiting {get{return waiting && !Terminal;}}
    public bool HasStart {get{return Waiting && active.HasValue;}}
    public bool Begin() {
        if (Terminal || waiting || Attempt>=2) return false;
        ++Attempt; ++serial; active=null; waiting=true;
        return true;
    }
    public void Started(ulong id) {
        if (waiting && !Terminal) active=id;
    }
    public bool Matches(ulong id) {
        return waiting && !Terminal && active.HasValue && id==active.Value;
    }
    public StartAction Completed(ulong id,bool success,int http,string status) {
        if (!Matches(id)) return StartAction.Ignore;
        // Older WebView2 runtimes may not expose HTTP status. Use IsSuccess then.
        if (success && (http==0 || (http>=200 && http<=299 && http!=204 && http!=205) || http==304)) {
            Stop(); return StartAction.Ready;
        }
        bool permanent=(http>=400 && http<500 && http!=408) || http==204 || http==205 ||
            status.IndexOf("Certificate",StringComparison.OrdinalIgnoreCase)>=0 ||
            status.IndexOf("Authentication",StringComparison.OrdinalIgnoreCase)>=0 ||
            status=="RedirectFailed" || status=="RedirectBlocked";
        return Failure(!permanent);
    }
    public StartAction Timeout(int token) {
        if (Terminal || !waiting || serial!=token) return StartAction.Ignore;
        return Failure(true);
    }
    public StartAction Failure(bool canRetry) {
        if (Terminal || !waiting) return StartAction.Ignore;
        waiting=false; active=null;
        if (canRetry && Attempt==1) return StartAction.Retry;
        Stop();return StartAction.Recover;
    }
    public void Stop() { Terminal=true;waiting=false;active=null;++serial; }
    public static string CheckService(string root,int expected,string actualRoot,int actualPid) {
        if (!string.Equals(root,actualRoot,StringComparison.OrdinalIgnoreCase)) return "后台目录与当前安装不一致";
        if (actualPid<=0 || (expected>0 && actualPid!=expected)) return "后台进程不一致";
        return null;
    }
    public static string ChildIssue(string line) {
        if (String.IsNullOrEmpty(line)) return null;
        if (line.Contains("WinError 10048")) return "本机地址已被使用 (10048)";
        if (line.Contains("WinError 10013")) return "系统拒绝绑定本地地址 (10013)";
        if (line.Contains("外置馆路径失效")) return "外置馆路径失效或与 data 目录冲突";
        if (line.Contains("请使用独立数据目录")) return "馆藏路径为链接";
        if (line.Contains("FileNotFoundError:")) return "后台缺少文件";
        if (line.Contains("PermissionError:")) return "后台文件访问被拒";
        if (line.Contains("ModuleNotFoundError:") || line.Contains("ImportError:")) return "后台组件导入失败";
        if (line.Contains("JSONDecodeError:")) return "数据格式错误 (JSON)";
        return null;
    }
    public static string Runtime(string version) {
        var match=Regex.Match(version??"",@"^\d{1,5}(?:\.\d{1,6}){1,3}");
        return match.Success?match.Value:"未知";
    }
    public static string Code(Exception ex) {
        return ex.GetType().Name+" (0x"+ex.HResult.ToString("X8")+")";
    }
}
