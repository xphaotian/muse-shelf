using System;
using System.IO;
using Kind=Microsoft.Web.WebView2.Core.CoreWebView2ProcessFailedKind;
using Reason=Microsoft.Web.WebView2.Core.CoreWebView2ProcessFailedReason;

// UI framework objects are local to the test. No live control, HTTP, tray,
// clipboard, personal profiles, shell, or executing the queued UI actions.
sealed partial class Shelf {
    const string Host="http://127.0.0.1:52489";
    static ReaderPass Library(){
        var p=new ReaderPass();
        p.Forward(ReaderStage.Environment,ReaderStage.Controller);
        p.Verify();p.Verified();
        return p;
    }
    static void CheckDirect(){
        var p=new ReaderPass();
        Checks.Assert(!p.Verified() && !p.Verify() && !p.Load.Waiting,"no early navigation");
        Checks.Assert(p.Forward(ReaderStage.Environment,ReaderStage.Controller) && p.Verify(),"controller enters identity recheck directly");
        Checks.Assert(!p.StartNavigation(Host,Host+"/",1) && !p.AdmitMessage(Host,Host+"/"),"no bridge or navigation during recheck");
        Checks.Assert(p.Verified() && p.Load.Waiting && !p.Verified() && !p.Verify(),"one in-flight request after verification");
        Checks.Assert(p.Destination(Host)==Host+"/" && !p.AdmitMessage(Host,Host+"/"),"root first; no bridge before navigation starts");
        Checks.Assert(p.TimeoutPhase.Contains("未收到馆藏导航开始"),"distinguish missing navigation");
        int i=0;
        foreach(string u in new[]{null,"about:blank","data:text/html;base64,ZW1wdHk=","file:///tmp/file",
            "https://example.invalid/",Host+"0/",Host+"@example.invalid/",Host+".test/",
            Host+"\\foo",Host+"/desktop-info",Host+ReaderPass.RetryPath,Host+"/?other=1"}){
            Checks.Assert(!p.StartNavigation(Host,u,3) && !p.AdmitMessage(Host,u),"reject unrelated URI during startup "+(++i));
        }
        Checks.Assert(!p.Load.HasStart && p.Load.Completed(3,false,0,"OperationCanceled")==StartAction.Ignore,
            "unrelated cancellation cannot end startup");
        Checks.Assert(p.StartNavigation(Host,Host+"/",4) && p.Load.HasStart && p.Load.Matches(4),"direct local document matched");
        Checks.Assert(!p.StartNavigation(Host,"about:blank",5) && p.Load.Matches(4) &&
            p.Load.Completed(5,false,0,"OperationCanceled")==StartAction.Ignore,"late unrelated event cannot steal the id");
        Checks.Assert(p.AdmitMessage(Host,Host+"/#home") && !p.AdmitMessage(Host,"data:text/html,0"),"only local app may indicate setup");
        Checks.Assert(p.TimeoutPhase.Contains("导航已开始") && !p.MarkDom(5),"ignore DOM event from unrelated ID");
        Checks.Assert(p.MarkDom(4) && !p.MarkDom(4) && p.TimeoutPhase.Contains("文档已加载"),"track DOM without making it a gate");
        Checks.Assert(p.Load.Completed(4,true,200,"OK")==StartAction.Ready &&
            p.Forward(ReaderStage.Library,ReaderStage.Settling),"ordinary setup works without JS signal");
        Checks.Assert(p.AdmitMessage(Host,Host+"/") && p.Forward(ReaderStage.Settling,ReaderStage.Open),"bridge and open transition");
        Checks.Assert(p.StartNavigation(Host,Host+"/#home",11) && p.AdmitMessage(Host,Host+"/index.html"),"normal reading after startup");
        Checks.Assert(!p.StartNavigation(Host,"data:text/html,X",12) && !p.AdmitMessage(Host,"about:blank") &&
            !p.AdmitMessage(Host,Host+"0/"),"no relaxed rules after opening");
        p.Close();
        Checks.Assert(!p.AdmitMessage(Host,Host+"/") && !p.StartNavigation(Host,Host+"/",4) && !p.Verify(),"close invalidates all events");
    }
    static void CheckRetry(){
        var p=Library();
        int first=p.Load.Serial;
        p.StartNavigation(Host,Host+"/",15);p.MarkDom(15);
        Checks.Assert(p.Load.Completed(15,false,0,"CannotConnect")==StartAction.Retry,"one transient retry");
        Checks.Assert(!p.StartNavigation(Host,Host+"/",16) && !p.AdmitMessage(Host,Host+"/") && p.Verify(),"retry stops navigation for identity recheck");
        Checks.Assert(!p.StartNavigation(Host,Host+ReaderPass.RetryPath,16),"retry cannot pre-empt verification");
        Checks.Assert(p.Verified() && !p.SawDom && p.Destination(Host)==Host+ReaderPass.RetryPath,"same-origin fallback only after recheck");
        Checks.Assert(!p.StartNavigation(Host,Host+"/",15) && p.StartNavigation(Host,p.Destination(Host),16),"ignore old root while retrying");
        Checks.Assert(p.Load.Timeout(first)==StartAction.Ignore && p.Load.Completed(15,true,200,"OK")==StartAction.Ignore,"late retry callbacks ignored");
        Checks.Assert(p.AdmitMessage(Host,p.Destination(Host)+"#home") && !p.AdmitMessage(Host,Host+"/"),"only retry document admits early messages");
        Checks.Assert(p.Load.Completed(16,true,200,"OK")==StartAction.Ready && !p.Verify(),"retry may succeed without separate probe");
        p=Library();
        Checks.Assert(p.Load.Timeout(p.Load.Serial)==StartAction.Retry && p.Verify() && p.Verified(),"no-start timeout retry");
        Checks.Assert(p.Load.Timeout(p.Load.Serial)==StartAction.Recover && !p.Verify(),"no third navigation on missing events");
        p=Library();p.StartNavigation(Host,Host+"/",33);
        Checks.Assert(!p.StartNavigation(Host,"https://other.invalid/",33) &&
            p.Load.Completed(33,false,0,"RedirectBlocked")==StartAction.Recover && !p.Verify(),"no retry on a blocked redirect");
    }
    static void CheckProcesses(){
        var p=Library();
        Checks.Assert(ReaderPass.MainFailure(Kind.BrowserProcessExited) && ReaderPass.MainFailure(Kind.RenderProcessExited) &&
            !ReaderPass.MainFailure(Kind.FrameRenderProcessExited),"distinguish primary loss from subframes");
        Checks.Assert(ReaderPass.Details(Kind.RenderProcessExited,Reason.Crashed,-1073741819).Contains("0xC0000005"),"preserve signed exit codes");
        Checks.Assert(ReaderPass.Details(Kind.RenderProcessExited,null,null).Contains("未提供"),"optional fields unavailable");
        Checks.Assert(p.ShortFailure(Kind.RenderProcessExited,null,5)=="馆藏页 1 · 渲染进程退出 (5)","5 does not imply a permission diagnosis");
        profile=Path.GetFullPath(@"qa\layout");port=52489;origin=Host;
        for(int i=0;i<3;i++){
            var app=new Shelf();
            try{
                p=app.pass;app.servicePid=4321;
                p.Forward(ReaderStage.Environment,ReaderStage.Controller);p.Verify();p.Verified();
                p.StartNavigation(Host,Host+"/",2);
                if(i>0){
                    p.Load.Completed(2,true,200,"OK");
                    p.Forward(ReaderStage.Library,ReaderStage.Settling);
                    if(i==2){p.Forward(ReaderStage.Settling,ReaderStage.Open);app.ready=true;}
                }
                app.ProcessIssue(Kind.GpuProcessExited,Reason.Crashed,8);
                Checks.Assert(app.Active && app.posted.Count==0,"auxiliary observation only "+i);
                app.ProcessIssue(Kind.RenderProcessExited,Reason.Crashed,5);
                Checks.Assert(!app.ready && !app.Active && app.fallback && app.posted.Count==1,"single recovery on real renderer crash "+i);
                Checks.Assert(p.Load.Completed(2,true,200,"OK")==StartAction.Ignore && !p.Verify(),"never switch profile or reload after process loss "+i);
                app.ProcessIssue(Kind.BrowserProcessExited,Reason.AbnormalExit,9);
                string report=app.Report();
                Checks.Assert(app.posted.Count==1 && !report.Contains("AbnormalExit"),"duplicate crash ignored "+i);
                Checks.Assert(report.Contains(Title+" "+Release+" · 启动诊断") && report.Contains("RenderProcessExited · Reason=Crashed · ExitCode=5 (0x00000005)") &&
                    !report.Contains(profile) && !report.Contains("PID 4321"),"reproducible sanitized native diagnostic "+i);
                Checks.Assert(app.server==null && app.servicePid==4321 && app.view==null,"pre-existing backend not claimed "+i);
                Checks.Assert(app.stateFile.EndsWith("window.json"),"preserve window preferences path "+i);
            }finally{app.posted.Clear();app.menu.Dispose();app.splash.Dispose();app.tray.Dispose();app.Dispose();}
        }
    }
    internal static void CheckReader(){CheckDirect();CheckRetry();CheckProcesses();}
}
