using System;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

sealed partial class Shelf {
    readonly ReaderPass pass=new ReaderPass();
    bool Active {get{return !quitting && !fallback && pass.Stage!=ReaderStage.Closed;}}

    void AddReaderView(){
        view=new WebView2{Dock=DockStyle.Fill,DefaultBackgroundColor=BackColor};
        Controls.Add(view);view.BringToFront();loading.BringToFront();
    }
    void ReleaseView(){
        var control=view;view=null;
        if(control==null || control.IsDisposed)return;
        try{control.Dispose();}catch(Exception e){Note("释放阅读窗口 · "+InitialLoad.Code(e));}
    }
    void FailReader(string detail){
        if(!Active)return;
        string line=pass.Phase+" · "+detail;
        Note(line);Recover(line);
    }
    async void LimitEnvironment(){
        await Task.Delay(25000);
        if(Active && (pass.Stage==ReaderStage.Environment || pass.Stage==ReaderStage.Controller))
            FailReader("初始化超时 (25 秒)");
    }
    async void StartReader(){
        try{
            LimitEnvironment();
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(profile,"WebView"));
            if(!Active)return;
            Note("WebView2 "+InitialLoad.Runtime(env.BrowserVersionString));
            pass.Forward(ReaderStage.Environment,ReaderStage.Controller);
            await view.EnsureCoreWebView2Async(env);
            if(!Active)return;
            var core=view.CoreWebView2;
            AttachReader(core);
            core.Settings.UserAgent+=" MuseShelfDesktop/1";
#if !MUSE_VISUAL
            core.Settings.UserAgent+=" MuseReading/4 MuseZabu/1 MuseChamber/3";
#endif
            if(!Active)return;
            loading.Text="正在打开"+Title+"…";
            // No NavigateToString, HTML injection, test URL, profile switch or
            // mandatory JS handshake. Recheck ownership before the first GET.
            await VerifyAndLoad(core);
        }catch(Exception ex){
            FailReader((ex is WebView2RuntimeNotFoundException?"未找到运行时 · ":"")+InitialLoad.Code(ex));
        }
    }
    void AttachReader(CoreWebView2 core){
        core.ProcessFailed+=(s,e)=>{
            if(!Active)return;
            CoreWebView2ProcessFailedReason? reason=null;
            int? code=null;
            try{reason=e.Reason;}catch(Exception){}
            try{code=e.ExitCode;}catch(Exception){}
            ProcessIssue(e.ProcessFailedKind,reason,code);
        };
        core.NewWindowRequested+=(s,e)=>{
            e.Handled=true;
            if(Active && ready && e.IsUserInitiated)External(e.Uri);
        };
        core.WebMessageReceived+=(s,e)=>{
            if(!Active || !pass.AdmitMessage(origin,e.Source))return;
            string key;try{key=e.TryGetWebMessageAsString();}catch(ArgumentException){return;}
#if MUSE_VISUAL
            if(!ready && key!="tone:dark" && key!="tone:light")return;
#else
            if(!ready && key!="tone:dark" && key!="tone:light" && key!="zabu:ready")return;
            if(key=="zabu:ready" && !pass.AppSignal){
                pass.AppSignal=true;Note("已收到馆藏界面就绪信号");
            }
#endif
            Native(key,e);
#if !MUSE_VISUAL
            if(key!=null && System.Text.RegularExpressions.Regex.IsMatch(key,"^[a-f0-9]{32}$"))
                External(origin+"/#transfer/"+key);
#endif
        };
        core.NavigationStarting+=(s,e)=>{
            if(!Active){e.Cancel=true;return;}
            if(pass.StartNavigation(origin,e.Uri,e.NavigationId)){
                if(pass.Stage==ReaderStage.Library)Note(pass.Phase+" · 导航开始");
                return;
            }
            e.Cancel=true;
            if(ready && e.IsUserInitiated)External(e.Uri);
            if(!ready && pass.Load.Matches(e.NavigationId))
                Decide(pass.Load.Completed(e.NavigationId,false,0,"RedirectBlocked"),"已阻止意外跳转",core);
            else if(!ready && pass.MinorEvents++<3)Note("已忽略非目标导航");
        };
        core.DOMContentLoaded+=(s,e)=>{
            if(Active && pass.MarkDom(e.NavigationId))Note(pass.Phase+" · DOM 已加载");
        };
        core.NavigationCompleted+=(s,e)=>{
            if(!Active || !pass.Load.Matches(e.NavigationId))return;
            int http=0;
            try{http=e.HttpStatusCode;}catch(Exception){}
            var status=e.IsSuccess?"OK":e.WebErrorStatus.ToString();
            var result=pass.Load.Completed(e.NavigationId,e.IsSuccess,http,status);
            string detail=(status=="OK" && result!=StartAction.Ready?"页面响应异常":status)+
                (http>0?" · HTTP "+http:" · 无 HTTP 状态码");
            Decide(result,detail,core);
        };
    }
    void ProcessIssue(CoreWebView2ProcessFailedKind kind,CoreWebView2ProcessFailedReason? reason,int? code){
        if(!Active)return;
        if(ReaderPass.MainFailure(kind)){
            Note(pass.Phase+" · "+ReaderPass.Details(kind,reason,code));
            // A crashed controller cannot be repaired by navigating again.
            // Do not change profiles, disable protections or spawn more hosts.
            Recover(pass.ShortFailure(kind,reason,code));
        }else if(pass.MinorEvents++<3)Note(pass.Phase+" · "+ReaderPass.Details(kind,reason,code));
    }
    async Task VerifyAndLoad(CoreWebView2 core){
        if(!Active || !pass.Verify())return;
        try{
            var issue=await VerifyAgain();
            if(!Active)return;
            if(issue!=null){FailReader(issue);return;}
            if(!pass.Verified())return;
            int token=pass.Load.Serial;
            Note("后台复核通过 · 直达馆藏 "+pass.Load.Attempt+"/2");
            string destination=pass.Destination(origin);
#if !MUSE_VISUAL
            if(DirectPending())destination+="#direct";
#endif
            core.Navigate(destination);
            await Task.Delay(8000);
            if(!Active || !pass.Load.Waiting || pass.Load.Serial!=token)return;
            if(pass.Load.HasStart)await Task.Delay(32000);
            if(!Active || !pass.Load.Waiting || pass.Load.Serial!=token)return;
            string phase=pass.TimeoutPhase;
            Decide(pass.Load.Timeout(token),phase,core);
        }catch(Exception ex){FailReader(InitialLoad.Code(ex));}
    }
    async void Decide(StartAction action,string detail,CoreWebView2 core){
        if(!Active || action==StartAction.Ignore)return;
        string line=pass.Phase+" · "+detail;
        Note(line);
        if(action==StartAction.Ready){
            if(!pass.Forward(ReaderStage.Library,ReaderStage.Settling))return;
            await Task.Delay(300);
            if(!Active || !pass.Forward(ReaderStage.Settling,ReaderStage.Open))return;
            try{ShowReader();}catch(Exception ex){FailReader(InitialLoad.Code(ex));}
        }else{
            // Let a ProcessFailed event that follows a navigation error win.
            await Task.Delay(650);
            if(!Active)return;
            if(action!=StartAction.Retry){Recover(line);return;}
            loading.Text="正在重新连接…";
            await VerifyAndLoad(core);
        }
    }
    void ShowReader(){
        if(!Active)return;
        caption.Text=Title+(recoveryProfile?" · 进度单独保存":"");
        splash.Stop();loading.Hide();view.Show();ready=true;
        tray.Text=Title+" "+Release;BuildMenu();
        if(!background && !Visible)Reveal();else if(Visible)view.Focus();
        if(recoveryProfile)tray.ShowBalloonTip(6500,Title,
            "已用备用桌面打开原馆。进度和偏好单独保存，原记录保留。右键托盘火焰可复制诊断。",ToolTipIcon.Info);
#if MUSE_VISUAL
        Note("桌面已打开 · 素材馆");
#else
        Note(initializing?"桌面已打开 · 首次建馆":"桌面已打开 · 已有馆藏");
#endif
        Log(Report());
#if !MUSE_VISUAL
        Drain();
#endif
    }
}
