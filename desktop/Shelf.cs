using System;
using System.IO;
using System.Net;
using System.Drawing;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

#if MUSE_VISUAL
[assembly:System.Reflection.AssemblyTitle("灵感素材馆 · Muse Visual")]
#else
[assembly:System.Reflection.AssemblyTitle("灵感收藏馆 · Muse Shelf")]
#endif
[assembly:System.Reflection.AssemblyVersion(Shelf.Release + ".0.0")]
[assembly:System.Reflection.AssemblyInformationalVersion(Shelf.Release)]

sealed partial class Shelf : Form {
    public const string Release = "4.3";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
#if !MUSE_VISUAL
    const string Title = "灵感收藏馆";
    const uint HotkeyLetter = 'M';
#endif
    static int port;
    static string origin, profile, instance;
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    static bool restart, recoveryProfile;
    static readonly object logLock = new object();
    readonly string startupLink = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup),instance + ".lnk");
    readonly string stateFile = Path.Combine(profile, "window.json");
    readonly NotifyIcon tray = new NotifyIcon();
    readonly WebView2 view = new WebView2();
    readonly Label loading = new Label();
    readonly System.Windows.Forms.Timer splash = new System.Windows.Forms.Timer { Interval = 800 };
    readonly ContextMenuStrip menu = new ContextMenuStrip();
    Process server;
    bool quitting, closing, ready, background, hotkey, maximized;
#if !MUSE_VISUAL
    bool initializing;
#else
    string library;
#endif
    class Info { public string root {get;set;} public string library {get;set;} public int pid {get;set;} }
    class State { public int X,Y,W,H; public bool Max,Hotkey; }

    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr hwnd,int id,uint modifiers,uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr hwnd,int id);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern bool SetDllDirectory(string folder);
    [STAThread] static void Main(string[] args){
        SetProcessDPIAware(); Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
        try {
#if MUSE_VISUAL
            ConfigureVisual();
            const string product = "MuseVisual";
#else
            const string product = "MuseShelf";
            string env = Environment.GetEnvironmentVariable("MUSE_SHELF_PORT");
            port = int.Parse(env ?? "8779");
            if(port<1 || port>65535)throw new Exception("端口设置不正确。");
            origin="http://127.0.0.1:"+port;
            instance="MuseShelf-"+port;
            profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MuseShelf",port.ToString());
#endif
            profile=DesktopSession.Profile(profile,product,port,out recoveryProfile);
#if !MUSE_VISUAL
            QueueFile(args);
#endif
            bool owner;
            using(var wake=new EventWaitHandle(false,EventResetMode.AutoReset,"Local\\"+instance,out owner)){
                if(!owner){
                    DesktopSession.GrantFocus(instance);
                    wake.Set();return;
                }
                if(recoveryProfile)Log("原桌面配置目录不可写，启用备用目录："+profile);
                SetDllDirectory(Path.Combine(Root,"runtime"));
                using(var hint=DesktopSession.Publish(instance))
                using(var app=new Shelf(Array.IndexOf(args,"--tray")>=0)){
                    var handle=app.Handle;
                    var notice=ThreadPool.RegisterWaitForSingleObject(wake,(o,t)=>{
                        try{app.BeginInvoke(new Action(app.Wake));}catch(InvalidOperationException){}
                    },null,-1,false);
                    app.BeginInvoke(new Action(app.Start));
                    Application.Run();notice.Unregister(null);
                }
            }
            if(restart){
#if MUSE_VISUAL
                Process.Start(new ProcessStartInfo(Application.ExecutablePath){UseShellExecute=false,WorkingDirectory=Root});
#else
                Process.Start(Application.ExecutablePath);
#endif
            }
        } catch(Exception e){Log(e.ToString());MessageBox.Show("无法启动"+Title+"。\n"+e.Message,Title);}
    }
    static void Log(string text){
        if(String.IsNullOrEmpty(profile))return;
        try{lock(logLock){var f=Path.Combine(profile,"desktop.log");
            if(File.Exists(f)&&new FileInfo(f).Length>512000){File.Copy(f,f+".old",true);File.WriteAllText(f,"");}
            File.AppendAllText(f,DateTime.Now+"  "+text+Environment.NewLine);}}
        catch(IOException){}catch(UnauthorizedAccessException){}catch(System.Security.SecurityException){}
    }
    Shelf(bool hidden){
        background=hidden; Text=Title;Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(22,28,30); ForeColor=Color.FromArgb(242,240,232);
        StartPosition=FormStartPosition.CenterScreen; MinimumSize=new Size(420,360);
        Size=new Size(Math.Min(1350,Screen.PrimaryScreen.WorkingArea.Width),Math.Min(900,Screen.PrimaryScreen.WorkingArea.Height));
        loading.Dock=DockStyle.Fill; loading.TextAlign=ContentAlignment.MiddleCenter;
        loading.Font=new Font("Microsoft YaHei UI",16);loading.ForeColor=Color.FromArgb(235,197,137);
#if MUSE_VISUAL
        loading.Text="灵 感 素 材 馆\n\nM U S E   V I S U A L";
#else
        loading.Text="灵 感 收 藏 馆\n\nM U S E   S H E L F";
#endif
        view.Dock=DockStyle.Fill;view.DefaultBackgroundColor=BackColor;Controls.Add(view);Controls.Add(loading);loading.BringToFront();
        tray.Icon=Icon;tray.Text=Title+" · 正在启动";tray.ContextMenuStrip=menu;
        tray.MouseClick+=(s,e)=>{if(e.Button==MouseButtons.Left)Reveal();};
        splash.Tick+=delegate{splash.Stop();if(!background)Reveal();};
        Chrome(); ReadState(); BuildMenu(); tray.Visible=true;
    }
    void ReadState(){
        try{
            if(!File.Exists(stateFile))return;
            var s=Json.Deserialize<State>(File.ReadAllText(stateFile));var r=new Rectangle(s.X,s.Y,s.W,s.H);
            var screen=Screen.FromRectangle(r).WorkingArea;
            if(r.Width>=420 && r.Height>=360 && screen.IntersectsWith(r)){
                r.Width=Math.Min(screen.Width,r.Width);r.Height=Math.Min(screen.Height,r.Height);
                r.X=Math.Max(screen.X,Math.Min(screen.Right-r.Width,r.X));r.Y=Math.Max(screen.Y,Math.Min(screen.Bottom-r.Height,r.Y));
                StartPosition=FormStartPosition.Manual;Bounds=r;
            }
            maximized=s.Max;if(s.Hotkey)ToggleHotkey();
        }catch(Exception ex){Log(ex.Message);}
    }
    void SaveState(){
        var r=WindowState==FormWindowState.Normal?Bounds:RestoreBounds;
        try{File.WriteAllText(stateFile,Json.Serialize(new State{X=r.X,Y=r.Y,W=r.Width,H=r.Height,Max=maximized,Hotkey=hotkey}));}
        catch(Exception ex){Log(ex.Message);}
    }
    void ToggleHotkey(){
        if(hotkey){UnregisterHotKey(Handle,1);hotkey=false;}
        else if(!(hotkey=RegisterHotKey(Handle,1,0x4003,HotkeyLetter)))MessageBox.Show("Ctrl + Alt + "+(char)HotkeyLetter+" 已被占用。",Title);
    }
    protected override void WndProc(ref Message msg){
        if(Borders(ref msg))return;if(msg.Msg==0x312)Reveal();base.WndProc(ref msg);
    }
    void Reveal(){
        if(quitting)return; background=false;
        var restoreMax=maximized;if(!Visible)Show();
        if(WindowState==FormWindowState.Minimized || restoreMax)WindowState=restoreMax?FormWindowState.Maximized:FormWindowState.Normal;
        Activate();SetForegroundWindow(Handle);if(ready)view.Focus();
    }
    protected override void OnResize(EventArgs e){
        base.OnResize(e);if(Visible && WindowState!=FormWindowState.Minimized)maximized=WindowState==FormWindowState.Maximized;
    }
    void Item(string title,Action action,bool enabled=true,bool check=false){
        var item=new ToolStripMenuItem(title){Enabled=enabled,Checked=check};
        item.Click+=delegate{try{action();}catch(Exception e){Log(e.ToString());MessageBox.Show(e.Message,Title);}};menu.Items.Add(item);
    }
    void BuildMenu(){
        menu.Items.Clear();
        if(recoveryProfile)Item("正在使用备用桌面配置…",()=>MessageBox.Show(
            "原配置目录不可写。窗口和阅读记录暂存于：\n"+profile+
            "\n\n已有记录未删除，原目录恢复可写后重启即可重新使用。馆藏和素材位置不变。",Title));
#if MUSE_VISUAL
        Item("打开素材馆",Reveal);
        Item("刷新素材馆",()=>Run("location.reload()"),ready);
        Item("打开素材库目录",OpenVisualLibrary,ready);
#else
        Item("打开收藏馆",Reveal);
        if(!initializing)Item("同步微信录音",()=>Run("syncVoice()"),ready);
        Item("刷新知识库",()=>Run("watchNow()"),ready&&!initializing);
        Item("打开知识库目录",async ()=>{
            try{
                var current=await Probe();
                if(current==null || !String.Equals(current.root,Root,StringComparison.OrdinalIgnoreCase)||
                   (server!=null && server.Id!=current.pid) || !Directory.Exists(current.library))
                    throw new DirectoryNotFoundException("请先选择灵感库位置。");
                Process.Start(current.library);
            } catch(Exception ex){MessageBox.Show(ex.Message,Title);}
        },ready);
        menu.Items.Add(new ToolStripSeparator());
        Item("从浏览器导入阅读记录…",()=>Run("importReading()"),ready&&!initializing);
#endif
        Item("在浏览器中打开",()=>Process.Start(origin+"/"),ready);
        Item("开机启动",()=>{
            if(File.Exists(startupLink))File.Delete(startupLink);
            else{
                dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
                dynamic lnk=shell.CreateShortcut(startupLink);lnk.TargetPath=Application.ExecutablePath;
                lnk.WorkingDirectory=Root;lnk.Arguments="--tray";lnk.Save();
            } BuildMenu();
        },true,File.Exists(startupLink));
        Item("快捷唤醒  Ctrl + Alt + "+(char)HotkeyLetter,()=>{ToggleHotkey();SaveState();BuildMenu();},true,hotkey);
        menu.Items.Add(new ToolStripSeparator());
        Item("重新启动",()=>Quit(true));
#if MUSE_VISUAL
        Item("退出素材馆",()=>Quit(false));
#else
        Item("退出收藏馆",()=>Quit(false));
#endif
    }
    async void Run(string script){
        Reveal();try{await view.ExecuteScriptAsync(script);}catch(Exception ex){Log(ex.Message);}
    }
#if !MUSE_VISUAL
    async Task<Info> Probe(){
        try{
            var req=(HttpWebRequest)WebRequest.Create(origin+"/desktop-info");req.Proxy=null; req.AllowAutoRedirect=false;
            var task=req.GetResponseAsync();
            if(await Task.WhenAny(task,Task.Delay(700))!=task){req.Abort();return null;}
            using(var response=await task)using(var reader=new StreamReader(response.GetResponseStream()))return Json.Deserialize<Info>(reader.ReadToEnd());
        }catch(WebException){return null;}
    }
    async Task Connect(){
        var info=await Probe();if(quitting)return;
        if(info==null){
            var start=new ProcessStartInfo(Path.Combine(Root,"runtime","python.exe"),"-B -X utf8 -u serve.py --desktop"){
                WorkingDirectory=Root, UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,
                RedirectStandardError=true,RedirectStandardOutput=true,StandardErrorEncoding=System.Text.Encoding.UTF8,StandardOutputEncoding=System.Text.Encoding.UTF8};
            server=new Process{StartInfo=start};server.ErrorDataReceived+=(s,e)=>{if(e.Data!=null)Log(e.Data);};
            server.Start();server.BeginErrorReadLine();server.BeginOutputReadLine();
            var timer=Stopwatch.StartNew();
            while(!quitting && timer.Elapsed.TotalSeconds<60){
                if(server.HasExited)break;
                await Task.Delay(120); info=await Probe();if(info!=null)break;
            }
        }
        if(quitting)return;
        if(info==null||!String.Equals(Root,info.root,StringComparison.OrdinalIgnoreCase)||(server!=null&&server.Id!=info.pid))
            throw new Exception("无法启动本地馆藏。请检查知识库目录，或先关闭占用端口 "+port+" 的旧窗口。");
        initializing=String.IsNullOrEmpty(info.library);
    }
#endif
    static void External(string url){
        Uri uri;if(Uri.TryCreate(url,UriKind.Absolute,out uri)&&(uri.Scheme=="https"||uri.Scheme=="http")){
            try{Process.Start(uri.AbsoluteUri);}catch(Exception ex){Log(ex.Message);}
        }
    }
    async void Start(){
        try{
            splash.Start();await Connect();if(quitting)return;
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(profile,"WebView"));
            if(quitting)return;await view.EnsureCoreWebView2Async(env);if(quitting)return;
            var core=view.CoreWebView2;
            core.Settings.UserAgent+=" MuseShelfDesktop/1";
#if !MUSE_VISUAL
            core.Settings.UserAgent+=" MuseReading/4 MuseZabu/1 MuseChamber/3";
#endif
            core.NewWindowRequested+=(s,e)=>{e.Handled=true;if(e.IsUserInitiated)External(e.Uri);};
            core.WebMessageReceived+=(s,e)=>{
                if(!e.Source.StartsWith(origin+"/",StringComparison.Ordinal))return;
                string key;try{key=e.TryGetWebMessageAsString();}catch(ArgumentException){return;}
                Native(key,e);
#if !MUSE_VISUAL
                if(key!=null && System.Text.RegularExpressions.Regex.IsMatch(key,"^[a-f0-9]{32}$"))External(origin+"/#transfer/"+key);
#endif
            };
            core.NavigationStarting+=(s,e)=>{if(!e.Uri.StartsWith(origin+"/",StringComparison.Ordinal)){e.Cancel=true;if(e.IsUserInitiated)External(e.Uri);}};
            core.NavigationCompleted+=(s,e)=>{
                if(quitting)return;
                if(!e.IsSuccess){
#if MUSE_VISUAL
                    if(!ready)Failed(new Exception("素材馆页面无法加载。"));
#else
                    if(!ready)Failed(new Exception("阅读页面无法加载。"));
#endif
                    return;
                }
                if(recoveryProfile&&!ready)tray.ShowBalloonTip(6000,Title,
                    "原配置目录不可写，已使用备用桌面配置。资料位置未变，详情见托盘菜单。",ToolTipIcon.Info);
                splash.Stop();loading.Hide();view.Show();ready=true;
#if !MUSE_VISUAL
                if(!initializing)Drain();
#endif
                tray.Text=Title+" "+Release;BuildMenu();if(!background && !Visible)Reveal();else if(Visible)view.Focus();
            };
            core.Navigate(origin+"/");
        }catch(Exception e){if(!quitting)Failed(e);}
    }
    void Failed(Exception ex){
        splash.Stop();Log(ex.ToString());
        MessageBox.Show((ex is WebView2RuntimeNotFoundException?"请先安装 Microsoft Edge WebView2 Runtime。":ex.Message)+"\n\n日志目录："+profile,Title,MessageBoxButtons.OK,MessageBoxIcon.Warning);
        Quit(false);
    }
    protected override void OnFormClosing(FormClosingEventArgs e){
        if(!quitting && e.CloseReason==CloseReason.UserClosing){
            e.Cancel=true;background=true;SaveState();Hide();
            if(ready)view.ExecuteScriptAsync(
#if !MUSE_VISUAL
                "checkpoint();"+
#endif
                "document.querySelectorAll('video,audio').forEach(m=>m.pause())");
            return;
        }
        base.OnFormClosing(e);if(!quitting)Quit(false);
    }
    async void Quit(bool again){
        if(closing)return;closing=true;quitting=true;restart=again;splash.Stop();
        SaveState();if(hotkey)UnregisterHotKey(Handle,1);
#if !MUSE_VISUAL
        try{if(ready)await Task.WhenAny(view.ExecuteScriptAsync("checkpoint()"),Task.Delay(1500));}catch(Exception e){Log(e.Message);}
#endif
        Hide();view.Dispose();tray.Text=Title+" · 正在结束服务";
        if(server!=null){
            try{
                server.StandardInput.Close();
#if MUSE_VISUAL
                await Task.Run(()=>{
                    if(server.WaitForExit(330000))return;
                    try{server.Kill();}catch(InvalidOperationException){if(!server.HasExited)throw;}
                    server.WaitForExit();
                });
#else
                await Task.Run(()=>server.WaitForExit());
#endif
            }
            catch(Exception e){Log(e.Message);}server.Dispose();
        }
        tray.Visible=false;tray.Dispose();menu.Dispose();splash.Dispose();Application.ExitThread();
    }
}
