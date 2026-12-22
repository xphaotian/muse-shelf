using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Threading.Tasks;
using System.Windows.Forms;

sealed partial class Shelf {
    sealed class StartProblem : Exception { internal StartProblem(string msg):base(msg){} }
    readonly List<string> history=new List<string>();
    readonly Stopwatch elapsed=Stopwatch.StartNew();
    volatile string childIssue;
    volatile string probeStatus="未收到响应";
    int servicePid;
    bool fallback,opening;
    Label feedback;
    Button browserButton;

    void Note(string label) {
        if(history.Count<64)history.Add("+"+elapsed.ElapsedMilliseconds+" ms  "+label);
    }
    string Report() {
        return Title+" "+Release+" · 启动诊断 · 端口 "+port+
            (recoveryProfile?" · 备用配置":"")+"\r\n"+String.Join("\r\n",history);
    }
    void CopyReport() {
        try { Clipboard.SetText(Report()); Tell("已复制启动诊断，不含文件名、个人路径或内容。"); }
        catch(Exception) { Tell("剪贴板正忙，请稍后重试，或截取本页的错误信息。"); }
    }
    void Tell(string text) {
        if(quitting)return;
        if(feedback!=null)feedback.Text=text;
        if(!Visible || feedback==null)tray.ShowBalloonTip(4000,Title,text,ToolTipIcon.Info);
    }

    // Confirm the same installation and service again. Never send a user
    // to a process that replaced our listener or to a URL from web content.
    async Task<string> VerifyAgain() {
        if(quitting || servicePid<=0)return "没有通过校验的本地后台";
        for(int i=0;i<2;i++){
            if(i!=0)await Task.Delay(400);
            if(quitting)return "正在退出";
            if(server!=null && server.HasExited)return "后台已退出 · 退出码 "+server.ExitCode;
            var info=await Probe();
            if(quitting)return "正在退出";
            if(info==null)continue;
            if(server!=null && server.HasExited)return "后台已退出 · 退出码 "+server.ExitCode;
            return InitialLoad.CheckService(Root,servicePid,info.root,info.pid);
        }
        return "后台未响应 · "+probeStatus;
    }
    async void OpenBrowser() {
        if(opening || quitting || servicePid<=0)return;
        opening=true;
        if(browserButton!=null)browserButton.Enabled=false;
        try {
            string problem=await VerifyAgain();
            if(quitting)return;
            if(problem!=null){
                Note("浏览器未打开 · "+problem);
                if(fallback)Reveal();
                Tell(problem+"。未打开浏览器，请复制诊断。");
                return;
            }
            Process.Start(new ProcessStartInfo(origin+"/"){UseShellExecute=true});
            if(fallback){
                Note("手动选择浏览器 · 已重新核验后台");
                Hide();
                tray.Text=Title+" · 浏览器模式";
                Tell(server==null?"浏览器沿用已有后台，退出启动器不会停止它。":"本地服务已保留在托盘。使用结束后，右键火焰选择“"+ExitTitle+"”。");
            }
        } catch(Exception ex) {
            if(!quitting) {
                Note("浏览器启动失败 · "+InitialLoad.Code(ex));
                if(fallback)Reveal();
                Tell("未能打开默认浏览器，请先检查默认浏览器设置。");
            }
        } finally {
            opening=false;
            if(!quitting && browserButton!=null)browserButton.Enabled=true;
        }
    }

    void Recover(string issue) {
        if(quitting || fallback)return;
        fallback=true;ready=false;if(pass!=null)pass.Close();splash.Stop();
        Note(servicePid>0?"已停止自动尝试 · 可手动转浏览器":"未连接馆藏 · 已停止");
        Log(Report());
        post(()=>{
            if(quitting)return;
            ReleaseView();
            caption.Text=Title+" · 启动详情";
            loading.Hide();
            ShowRecovery(issue);
            tray.Text=Title+" · 启动详情";
            BuildMenu();Reveal();
        });
    }

    void ShowRecovery(string problem) {
        bool canBrowse=servicePid>0;
        var page=new Panel{Dock=DockStyle.Fill,AutoScroll=true,BackColor=Color.FromArgb(22,28,30)};
        var card=new FlowLayoutPanel{AutoSize=true,AutoSizeMode=AutoSizeMode.GrowAndShrink,
            FlowDirection=FlowDirection.TopDown,WrapContents=false,Margin=Padding.Empty};
        var gold=Color.FromArgb(235,197,137);
        var quiet=Color.FromArgb(182,191,191);
        Func<string,float,Color,Label> line=(text,size,color)=>{
            var label=new Label{Text=text,AutoSize=true,UseMnemonic=false,ForeColor=color,
                Font=new Font("Microsoft YaHei UI",size),Margin=new Padding(0,0,0,10)};
            card.Controls.Add(label);
            return label;
        };
        line(Title+"    /    "+Release,9,gold);
        line(canBrowse?"桌面窗口暂不可用":"本地馆藏未能启动",17,Color.WhiteSmoke);
        line(problem,11,gold);
#if MUSE_VISUAL
        const string browserHint="浏览器可以继续看素材，外观偏好可能不同。";
#else
        const string browserHint="浏览器进度单独保存，问扎布请手动复制。";
#endif
        line(canBrowse?"由工具代启？请退出后双击 "+Title+".exe。\n"+browserHint:
            "未打开其他服务，也没有切换端口。请复制诊断后退出。",10,quiet);
        var row=new FlowLayoutPanel {AutoSize=true,AutoSizeMode=AutoSizeMode.GrowAndShrink,
            WrapContents=true,Margin=new Padding(0,6,0,4)};
        card.Controls.Add(row);
        Func<string,Action,bool,Button> action=(text,run,primary)=>{
            var b=new Button{Text=text,AutoSize=true,AutoSizeMode=AutoSizeMode.GrowAndShrink,
                Padding=new Padding(10,5,10,5),Margin=new Padding(0,0,8,6),
                Font=new Font("Microsoft YaHei UI",10),FlatStyle=FlatStyle.Flat,Cursor=Cursors.Hand,
                ForeColor=primary?page.BackColor:Color.WhiteSmoke,
                BackColor=primary?gold:Color.FromArgb(45,55,56)};
            b.FlatAppearance.BorderSize=0;
            b.Click+=delegate{run();};
            row.Controls.Add(b);return b;
        };
        action("复制诊断",CopyReport,true);
        if(canBrowse)browserButton=action("在浏览器中继续",OpenBrowser,false);
        action("退出",()=>Quit(false),false);
        feedback=line(canBrowse?(server==null?"沿用已有后台，退出此窗口不会停止它。":"使用结束后，右键托盘火焰 → "+ExitTitle+"。"):"诊断不含文件名、个人路径或内容。",9,quiet);
        page.Controls.Add(card);
        Controls.Add(page);page.BringToFront();
        bool layout=false;
        Action arrange=()=>{
            if(layout || page.IsDisposed)return;
            layout=true;
            try{
                int width=Math.Max(230,Math.Min(610,page.ClientSize.Width-56));
                var max=new Size(width,0);
                card.MaximumSize=max;
                foreach(Control item in card.Controls)item.MaximumSize=max;
                card.PerformLayout();
                card.Location=new Point(Math.Max(14,(page.ClientSize.Width-card.Width)/2),
                                        Math.Max(14,(page.ClientSize.Height-card.Height)/2));
            } finally {layout=false;}
        };
        page.ClientSizeChanged+=delegate{arrange();};
        feedback.TextChanged+=delegate{arrange();};
        arrange();
    }
}
