using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

sealed partial class Shelf {
    Task<Info> Probe(){
        // Check installation directory and process ID. Bound the body
        // as well as the connection and never wait for a response on the UI thread.
        return Task.Run<Info>(()=>{
            try{
                var req=(HttpWebRequest)WebRequest.Create(origin+"/desktop-info");
                req.Proxy=null;req.AllowAutoRedirect=false;
                req.Timeout=1400;req.ReadWriteTimeout=1400;req.KeepAlive=false;
                using(var response=(HttpWebResponse)req.GetResponse()){
                    if(response.StatusCode!=HttpStatusCode.OK || response.ContentLength<1 || response.ContentLength>65536){
                        probeStatus="后台标识响应异常";return null;
                    }
                    using(var reader=new StreamReader(response.GetResponseStream())){
                        var info=new JavaScriptSerializer().Deserialize<Info>(reader.ReadToEnd());
                        if(info==null || info.pid<=0 || String.IsNullOrEmpty(info.root)){
                            probeStatus="不是馆藏服务的响应";return null;
                        }
#if MUSE_VISUAL
                        if(info.edition!="visual" || String.IsNullOrEmpty(info.library)){
#else
                        if(!String.IsNullOrEmpty(info.edition) || info.library==null){
#endif
                            probeStatus="后台类型不匹配";return null;
                        }
                        probeStatus="正常";return info;
                    }
                }
            }catch(WebException ex){
                probeStatus=ex.Status.ToString();
                if(ex.Response!=null)ex.Response.Close();
            }catch(Exception ex){probeStatus=InitialLoad.Code(ex);}
            return null;
        });
    }
    async Task Connect(){
#if MUSE_VISUAL
        CheckVisualPort();
        Info info=null;
        const string script="serve_visual.py";
#else
        var info=await Probe();if(quitting)return;
        const string script="serve.py";
#endif
        if(info==null){
            var start=new ProcessStartInfo(Path.Combine(Root,"runtime","python.exe"),"-B -X utf8 -u "+script+" --desktop"){
                WorkingDirectory=Root, UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,
                RedirectStandardError=true,RedirectStandardOutput=true,StandardErrorEncoding=System.Text.Encoding.UTF8,StandardOutputEncoding=System.Text.Encoding.UTF8};
#if MUSE_VISUAL
            start.EnvironmentVariables[VisualPortVariable]=port.ToString();
#endif
            var child=new Process{StartInfo=start};
            child.ErrorDataReceived+=(s,e)=>{
                var issue=InitialLoad.ChildIssue(e.Data);
                if(issue!=null)childIssue=issue;
            };
            try{child.Start();}catch{child.Dispose();throw;}
            server=child;
            server.BeginErrorReadLine();server.BeginOutputReadLine();
            var timer=Stopwatch.StartNew();
            while(!quitting && timer.Elapsed.TotalSeconds<60){
                if(server.HasExited)break;
                await Task.Delay(120); info=await Probe();if(info!=null)break;
            }
        }
        if(quitting)return;
        if(server!=null && server.HasExited){
            int code=server.ExitCode;
            await Task.Delay(100);
            throw new StartProblem((childIssue??"后台提前退出")+" · 退出码 "+code);
        }
        if(info==null)throw new StartProblem("等待后台超时 · "+probeStatus);
        var mismatch=InitialLoad.CheckService(Root,server==null?0:server.Id,info.root,info.pid);
        if(mismatch!=null)throw new StartProblem(mismatch);
        servicePid=info.pid;
#if MUSE_VISUAL
        library=info.library;
        Note("后台已核验 · 素材馆 · 本次启动");
#else
        initializing=String.IsNullOrEmpty(info.library);
        Note("后台已核验 · "+(initializing?"首次建馆":"已有馆藏")+
             (server==null?" · 复用，不接管":" · 本次启动"));
#endif
    }
}
