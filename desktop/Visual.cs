#if MUSE_VISUAL
using System;
using System.IO;
using System.Diagnostics;
using System.Net;
using System.Net.NetworkInformation;

sealed partial class Shelf {
    const string Title = "灵感素材馆";
    const string ExitTitle = "退出素材馆";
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

    // The standalone board always owns its backend. Never take over a listener.
    static void CheckVisualPort(){
        foreach(var endpoint in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners()){
            if(endpoint.Port==port && (endpoint.Address.Equals(IPAddress.Loopback) ||
                endpoint.Address.Equals(IPAddress.Any) || endpoint.Address.Equals(IPAddress.IPv6Any)))
                throw new StartProblem("本地端口 "+port+" 已被占用。请为素材馆设置另一个 MUSE_VISUAL_PORT。");
        }
    }
}
#endif
