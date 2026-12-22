using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Windows.Forms;
using System.Collections.Generic;

static class Checks {
    static int count;
    internal static void Assert(bool ok,string test) {
        if(!ok)throw new InvalidOperationException("FAILED "+test);
        Console.WriteLine("OK  "+test);count++;
    }
    static void Navigation() {
        var x=new InitialLoad();
        Assert(x.Begin() && !x.Begin(),"one pending navigation");
        Assert(x.Completed(9,false,0,"OperationCanceled")==StartAction.Ignore,"ignore earlier about:blank completion");
        x.Started(10);x.Started(11);
        Assert(x.Completed(10,false,0,"OperationCanceled")==StartAction.Ignore,"ignore superseded navigation id");
        Assert(x.Completed(11,true,200,"OK")==StartAction.Ready,"show desktop on successful HTML");
        Assert(x.Completed(11,false,0,"Unknown")==StartAction.Ignore && !x.Begin(),"ignore trailing event after successful start");
        x=new InitialLoad();x.Begin();x.Started(1);
        Assert(x.Completed(1,false,0,"CannotConnect")==StartAction.Retry,"retry transient connect error");
        int first=x.Serial;
        Assert(x.Completed(1,false,0,"CannotConnect")==StartAction.Ignore,"ignore duplicate callback during delay");
        Assert(x.Begin() && x.Attempt==2,"start second request");
        x.Started(2);
        Assert(x.Timeout(first)==StartAction.Ignore,"old timer must not end second request");
        Assert(x.Completed(1,true,200,"OK")==StartAction.Ignore,"stale success must not end second request");
        Assert(x.Completed(2,true,200,"OK")==StartAction.Ready,"second attempt may succeed");
        x=new InitialLoad();x.Begin();x.Started(1);
        Assert(x.Completed(1,false,0,"OperationCanceled")==StartAction.Retry,"one retry for active cancellation");
        x.Begin();x.Started(2);
        Assert(x.Completed(2,false,0,"ConnectionReset")==StartAction.Recover,"repeated failure must offer browser");
        Assert(!x.Begin() && x.Timeout(x.Serial)==StartAction.Ignore,"no third attempt or repeated recovery");
        x=new InitialLoad();x.Begin();
        Assert(x.Timeout(x.Serial)==StartAction.Retry,"handle missing navigation event");
        x.Begin();
        Assert(x.Timeout(x.Serial)==StartAction.Recover,"timeout is bounded");
        foreach(int n in new int[]{204,205,401,403,404,407}){
            x=new InitialLoad();x.Begin();x.Started(20);
            Assert(x.Completed(20,true,n,"OK")==StartAction.Recover,"no ready state on HTTP "+n);
        }
        foreach(string error in new[]{"CertificateIsInvalid","ValidProxyAuthenticationRequired","RedirectBlocked"}) {
            x=new InitialLoad();x.Begin();x.Started(55);
            Assert(x.Completed(55,false,0,error)==StartAction.Recover,"no automatic retries: "+error);
        }
        x=new InitialLoad();x.Begin();x.Started(30);
        Assert(x.Completed(30,false,503,"Unknown")==StartAction.Retry,"one retry on service unavailable");
        x.Begin();x.Started(31);
        Assert(x.Completed(31,true,0,"OK")==StartAction.Ready,"support runtime without HTTP status");
        x=new InitialLoad();x.Begin();x.Started(40);x.Stop();
        Assert(!x.Begin() && x.Completed(40,false,0,"Unknown")==StartAction.Ignore,"stop cancels pending work");
    }
    static void Identities(){
        Assert(InitialLoad.CheckService("ROOT",9001,"Root",9001)==null,"case-insensitive local root");
        Assert(InitialLoad.CheckService("ROOT",0,"Root",87)==null,"allow an already verified running service");
        Assert(InitialLoad.CheckService("ROOT",9001,"Other",9001)!=null,"reject different install");
        Assert(InitialLoad.CheckService("ROOT",9001,"ROOT",9002)!=null,"reject replacement listener");
        Assert(InitialLoad.CheckService("ROOT",0,"ROOT",0)!=null,"require valid PID");
        Assert(InitialLoad.Runtime(@"151.0.4444.9 beta C:\user\private")=="151.0.4444.9","runtime contains version only");
        Assert(!InitialLoad.Code(new IOException(@"C:\user\private")).Contains("private"),"exception is sanitized");
        Assert(!InitialLoad.ChildIssue("FileNotFoundError: user/private").Contains("private"),"do not export error text");
        Assert(InitialLoad.ChildIssue("user/private text")==null,"do not export unrelated logs");
        Assert(InitialLoad.ChildIssue("WinError 10048").Contains("10048"),"address conflict");
        Assert(InitialLoad.ChildIssue("WinError 10013").Contains("10013"),"access refused");
        Assert(InitialLoad.ChildIssue("外置馆路径失效").Contains("外置馆"),"bad library location");
#if MUSE_VISUAL
        Assert(ReaderPass.RetryPath=="/visual.html?muse-start=retry","standalone retry opens the board");
#else
        Assert(ReaderPass.RetryPath=="/index.html?muse-start=retry","full retry opens the reader");
#endif
    }
    [STAThread] static int Main() {
        Console.OutputEncoding=Encoding.UTF8;
        try{
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Navigation();Identities();Shelf.CheckReader();Shelf.CheckRecovery();
            Console.WriteLine(count+" checks passed; offline only; no browser, HTTP or personal profiles.");return 0;
        }catch(Exception ex){Console.WriteLine(ex.GetType().Name+": "+ex.Message+"\n"+ex.StackTrace);return 1;}
    }
}

// Offline rendering only. This constructor is not compiled into either launcher.
// No visible tray, initialized WebView2, service, browser, network or real profile.
sealed partial class Shelf {
    readonly Queue<Action> posted=new Queue<Action>();
    Shelf() {post=action=>posted.Enqueue(action);}
    internal static void CheckRecovery(){
        profile=Path.GetFullPath(@"qa\layout");port=52489;instance="OfflineRenderer";
        foreach(int w in new int[]{790,412,413})using(var app=new Shelf()){
            bool active=w!=413;
            app.servicePid=active?611:0;
            app.Size=new Size(w+16,530);
            app.fallback=true;
            string summary=Library().ShortFailure(Microsoft.Web.WebView2.Core.CoreWebView2ProcessFailedKind.RenderProcessExited,
                Microsoft.Web.WebView2.Core.CoreWebView2ProcessFailedReason.Crashed,5);
            app.ShowRecovery(active?summary:"后台提前退出 · 退出码 1");
            var page=(Panel)app.Controls[0];
            app.Controls.Remove(page);
            using(page) {
                page.Dock=DockStyle.None;
                page.Size=new Size(w,w>600?430:312);
                page.CreateControl();
                page.PerformLayout();
                using(var bmp=new Bitmap(page.Width,page.Height)) {
                    page.DrawToBitmap(bmp,new Rectangle(0,0,page.Width,page.Height));
                    if(Environment.GetEnvironmentVariable("MUSE_TEST_RENDER")=="1")
                        bmp.Save("qa/view-"+Title+"-"+w+".png",System.Drawing.Imaging.ImageFormat.Png);
                }
                var card=(FlowLayoutPanel)page.Controls[0];
                var row=card.Controls.OfType<FlowLayoutPanel>().Single();
                Checks.Assert(row.Controls.Count==(active?3:2),"recovery actions "+w);
                Checks.Assert((app.browserButton!=null)==active,"browser offered only after verification "+w);
                Checks.Assert(row.Controls[0].Text=="复制诊断","copy first, no automatic browser action "+w);
                Checks.Assert(!active || card.Controls.OfType<Label>().Any(c=>c.Text=="馆藏页 1 · 渲染进程退出 · Crashed (5)"),"concise on-screen diagnosis "+w);
                Checks.Assert(card.Left>=0 && card.Right<=page.ClientSize.Width,"card fits width "+w);
                Checks.Assert(row.Controls.Cast<Control>().All(c=>c.Right<=row.ClientSize.Width && c.Bottom<=row.ClientSize.Height),"buttons accessible "+w);
                app.BuildMenu();
                Checks.Assert(app.menu.Items.Count==(active?5:4) && app.menu.Items[app.menu.Items.Count-1].Text==ExitTitle,"browser-only tray options "+w);
                app.Note("读页日志");
                Checks.Assert(!app.Report().Contains(profile) && !app.Report().Contains("PID 611"),"copy excludes private details "+w);
                app.SaveState();
                Checks.Assert(!File.Exists(app.stateFile),"no window-state write on failure "+w);
            }
            app.ReleaseView();app.menu.Dispose();app.tray.Dispose();app.splash.Dispose();
        }
    }
}
