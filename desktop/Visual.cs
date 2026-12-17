#if MUSE_VISUAL
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Text;
using System.Threading.Tasks;

sealed partial class Shelf {
    const string Title = "灵感素材馆";
    const uint HotkeyLetter = 'V';
    const string VisualPortVariable = "MUSE_VISUAL_PORT";

    static void ConfigureVisual(){
        if(!int.TryParse(Environment.GetEnvironmentVariable(VisualPortVariable) ?? "8789",out port) || port<1 || port>65535)
            throw new ArgumentException("MUSE_VISUAL_PORT 必须是 1 到 65535 之间的端口号。");
        origin="http://127.0.0.1:"+port;
        instance="MuseVisual-"+port;

        string state=Environment.GetEnvironmentVariable("MUSE_STATE");
        string profileRoot=String.IsNullOrWhiteSpace(state)
            ? Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
            : Path.GetFullPath(Path.Combine(Root,state));
        profile=Path.Combine(profileRoot,"MuseVisual",port.ToString());
    }

    void OpenVisualLibrary(){
        if(String.Equals(library,Path.Combine(Root,"我的素材"),StringComparison.OrdinalIgnoreCase))
            Directory.CreateDirectory(library);
        if(!Directory.Exists(library))throw new DirectoryNotFoundException("素材库目录不可用。");
        Process.Start(library);
    }

    async Task<string> RequestVisual(string path,bool readBody){
        var request=(HttpWebRequest)WebRequest.Create(origin+path);
        request.Proxy=null;
        request.AllowAutoRedirect=false;
        var deadline=Task.Delay(700);
        try{
            var responseTask=request.GetResponseAsync();
            if(await Task.WhenAny(responseTask,deadline)!=responseTask)return null;
            using(var response=(HttpWebResponse)await responseTask){
                if((int)response.StatusCode<200 || (int)response.StatusCode>=300)return null;
                if(!readBody)return String.Empty;
                using(var reader=new StreamReader(response.GetResponseStream())){
                    var body=reader.ReadToEndAsync();
                    if(await Task.WhenAny(body,deadline)!=body){request.Abort();return null;}
                    return await body;
                }
            }
        }catch(WebException){return null;}
        catch(IOException){return null;}
        finally{request.Abort();}
    }

    async Task Connect(){
        foreach(var endpoint in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()){
            if(endpoint.Port==port && (endpoint.Address.Equals(IPAddress.Loopback) ||
                endpoint.Address.Equals(IPAddress.Any) || endpoint.Address.Equals(IPAddress.IPv6Any)))
                throw new InvalidOperationException("本地端口 "+port+" 已被占用。请为素材馆设置另一个 MUSE_VISUAL_PORT。");
        }

        var start=new ProcessStartInfo(Path.Combine(Root,"runtime","python.exe"),"-B -X utf8 -u serve_visual.py --desktop"){
            WorkingDirectory=Root,UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,
            RedirectStandardError=true,RedirectStandardOutput=true,StandardErrorEncoding=Encoding.UTF8,StandardOutputEncoding=Encoding.UTF8};
        start.EnvironmentVariables[VisualPortVariable]=port.ToString();
        server=new Process{StartInfo=start};
        server.ErrorDataReceived+=(s,e)=>{if(e.Data!=null)Log(e.Data);};
        server.Start();
        server.BeginErrorReadLine();
        server.BeginOutputReadLine();

        var timer=Stopwatch.StartNew();
        while(!quitting && !server.HasExited && timer.Elapsed.TotalSeconds<60){
            if(await RequestVisual("/health",false)!=null && !quitting){
                string body=await RequestVisual("/desktop-info",true);
                if(quitting)return;
                if(body!=null){
                    var info=Json.Deserialize<Info>(body);
                    if(info==null || info.pid!=server.Id || !String.Equals(Root,info.root,StringComparison.OrdinalIgnoreCase))
                        throw new InvalidOperationException("端口 "+port+" 上的服务与此素材馆入口不匹配。");
                    library=info.library;
                    return;
                }
            }
            await Task.Delay(120);
        }
        if(!quitting)throw new InvalidOperationException("无法启动素材馆服务。请检查 serve_visual.py 和端口 "+port+"。");
    }
}
#endif
