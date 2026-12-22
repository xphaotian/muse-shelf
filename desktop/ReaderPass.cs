using System;
using Microsoft.Web.WebView2.Core;

// The first document is always the real, verified collection or setup page.
// Never introduce a data:/about: document to test the renderer.
enum ReaderStage { Environment, Controller, Verify, Library, Settling, Open, Closed }
sealed class ReaderPass {
    internal readonly InitialLoad Load=new InitialLoad();
    internal ReaderStage Stage {get;private set;}
    internal int MinorEvents;
    internal bool SawDom {get;private set;}
#if MUSE_VISUAL
    internal const string RetryPath="/visual.html?muse-start=retry";
#else
    internal const string RetryPath="/index.html?muse-start=retry";
    internal bool AppSignal;
#endif
    internal string Phase {
        get {
            switch(Stage){
                case ReaderStage.Environment:return "创建环境";
                case ReaderStage.Controller:return "创建窗口";
                case ReaderStage.Verify:return "复核后台";
                case ReaderStage.Library:return "馆藏页 "+Load.Attempt;
                case ReaderStage.Settling:return "馆藏页加载后";
                case ReaderStage.Open:return "使用中";
                default:return "已结束";
            }
        }
    }
    internal bool Forward(ReaderStage from,ReaderStage to) {
        if(Stage!=from || from==ReaderStage.Closed || (int)to!=(int)from+1)return false;
        Stage=to;return true;
    }
    internal bool Verify() {
        if(Stage==ReaderStage.Controller)return Forward(ReaderStage.Controller,ReaderStage.Verify);
        if(Stage!=ReaderStage.Library || Load.Waiting || Load.Terminal)return false;
        Stage=ReaderStage.Verify;return true;
    }
    internal string Destination(string origin) {
        return origin+(Load.Attempt==1?"/":RetryPath);
    }
    internal bool Verified() {
        if(Stage!=ReaderStage.Verify || !Load.Begin())return false;
        SawDom=false;
#if !MUSE_VISUAL
        AppSignal=false;
#endif
        return Forward(ReaderStage.Verify,ReaderStage.Library);
    }
    static bool SameOrigin(string origin,string uri){
        return !String.IsNullOrEmpty(origin) && uri!=null && uri.StartsWith(origin+"/",StringComparison.Ordinal);
    }
    static string WithoutHash(string uri){
        int hash=uri.IndexOf('#');
        return hash<0?uri:uri.Substring(0,hash);
    }
    internal bool StartNavigation(string origin,string uri,ulong id){
        if(!SameOrigin(origin,uri))return false;
        if(Stage==ReaderStage.Open)return true;
        if(WithoutHash(uri)!=Destination(origin))return false;
        if(Stage==ReaderStage.Settling)return true;
        if(Stage!=ReaderStage.Library || !Load.Waiting)return false;
        Load.Started(id);return true;
    }
    internal bool AdmitMessage(string origin,string uri){
        if(!SameOrigin(origin,uri))return false;
        if(Stage==ReaderStage.Open)return true;
        return (Load.HasStart || Stage==ReaderStage.Settling) && WithoutHash(uri)==Destination(origin);
    }
    internal bool MarkDom(ulong id){
        if(!Load.Matches(id) || SawDom)return false;
        SawDom=true;return true;
    }
    internal string TimeoutPhase {
        get{return !Load.HasStart?"未收到馆藏导航开始事件":SawDom?"文档已加载，未收到完成事件":"导航已开始，未收到文档事件";}
    }
    internal void Close(){Stage=ReaderStage.Closed;Load.Stop();}
    internal static bool MainFailure(CoreWebView2ProcessFailedKind kind) {
        return kind==CoreWebView2ProcessFailedKind.RenderProcessExited ||
            kind==CoreWebView2ProcessFailedKind.BrowserProcessExited;
    }
    internal string ShortFailure(CoreWebView2ProcessFailedKind kind,CoreWebView2ProcessFailedReason? reason,int? code) {
        string process=kind==CoreWebView2ProcessFailedKind.RenderProcessExited?"渲染进程":"浏览器进程";
        return Phase+" · "+process+"退出"+(reason.HasValue?" · "+reason.Value:"")+
            (code.HasValue?" ("+code.Value+")":"");
    }
    internal static string Details(CoreWebView2ProcessFailedKind kind,CoreWebView2ProcessFailedReason? reason,int? code){
        return kind+" · Reason="+(reason.HasValue?reason.Value.ToString():"未提供")+
            " · ExitCode="+(code.HasValue?code.Value+" (0x"+code.Value.ToString("X8")+")":"未提供");
    }
}
