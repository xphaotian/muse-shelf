using System;
using System.IO;
using System.Drawing;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;

sealed class MaximizeButton : Button {
    bool mouseFocus;
    public Color FocusColor { get; set; }

    // WinForms draws a separate default-button border after focus leaves,
    // even with BorderSize = 0. The form still routes Enter to this button.
    public override void NotifyDefault(bool value) { base.NotifyDefault(false); }

    protected override bool ShowFocusCues { get { return false; } }
    protected override void OnPaint(PaintEventArgs e) {
        base.OnPaint(e);
        if (!Focused || mouseFocus || !base.ShowFocusCues) return;
        using (var pen = new Pen(SystemInformation.HighContrast ? SystemColors.WindowText : FocusColor))
            e.Graphics.DrawRectangle(pen, 3, 3, Width-7, Height-7);
    }
    protected override void OnMouseDown(MouseEventArgs e) {
        if (e.Button == MouseButtons.Left) { mouseFocus = true; Invalidate(); }
        base.OnMouseDown(e);
    }
    protected override void OnKeyDown(KeyEventArgs e) {
        if (mouseFocus) { mouseFocus = false; Invalidate(); }
        base.OnKeyDown(e);
    }
    protected override void OnGotFocus(EventArgs e) { base.OnGotFocus(e); Invalidate(); }
    protected override void OnLostFocus(EventArgs e) { mouseFocus = false; base.OnLostFocus(e); Invalidate(); }
    protected override void OnChangeUICues(UICuesEventArgs e) { base.OnChangeUICues(e); Invalidate(); }
}

sealed partial class Shelf {
    readonly Panel bar = new Panel{Dock=DockStyle.Top,Height=34};
    readonly Label caption = new Label{Dock=DockStyle.Fill,Text=Title,TextAlign=ContentAlignment.MiddleLeft,Padding=new Padding(36,0,0,0),Font=new Font("Microsoft YaHei UI",9)};
    readonly MaximizeButton maxButton=new MaximizeButton();
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr window,int msg,IntPtr w,IntPtr l);
    protected override CreateParams CreateParams {
        get{var p=base.CreateParams;p.Style|=0x00040000|0x00020000|0x00010000|0x00080000;return p;}
    }
    bool applyingWindowPos;
    protected override void SetBoundsCore(int x,int y,int width,int height,BoundsSpecified specified){
        // On restore WinForms can add the invisible frame to the size Windows
        // just restored. Only discard that exact second adjustment, at any DPI.
        if(applyingWindowPos && specified==BoundsSpecified.All && WindowState==FormWindowState.Normal
            && x==Left && y==Top && new Size(width,height)==base.SizeFromClientSize(ClientSize)){
            width=ClientSize.Width;
            height=ClientSize.Height;
        }
        base.SetBoundsCore(x,y,width,height,specified);
    }
    void SwitchSize(){
        if(WindowState==FormWindowState.Maximized)WindowState=FormWindowState.Normal;
        else WindowState=FormWindowState.Maximized;
    }
    void Theme(bool light){
        bar.BackColor=light?Color.FromArgb(235,232,222):Color.FromArgb(33,40,42);
        bar.ForeColor=light?Color.FromArgb(56,65,65):Color.FromArgb(214,220,216);
        BackColor=light?Color.FromArgb(247,244,235):Color.FromArgb(22,28,30);
        foreach(Control item in bar.Controls){
            var b=item as Button;
            if(b!=null)b.FlatAppearance.MouseOverBackColor=b.Name=="close"?Color.FromArgb(195,66,62):light?Color.FromArgb(221,218,206):Color.FromArgb(53,62,65);
        }
        maxButton.FlatAppearance.MouseDownBackColor=light?Color.FromArgb(208,204,191):Color.FromArgb(67,77,80);
        maxButton.FocusColor=light?Color.FromArgb(116,77,28):Color.FromArgb(235,197,137);
        if(ready||view.CoreWebView2!=null)view.DefaultBackgroundColor=BackColor;
    }
    void WindowButton(Button b,string glyph,string title,string name,Action act){
        b.Text=glyph;b.Font=new Font("Segoe MDL2 Assets",9);b.Name=name;b.AccessibleName=title;
        b.TabStop=b==maxButton;b.FlatStyle=FlatStyle.Flat;b.FlatAppearance.BorderSize=0;
        b.Dock=DockStyle.Right;b.Width=46;b.Click+=delegate{act();};bar.Controls.Add(b);
    }
    void Chrome(){
        FormBorderStyle=FormBorderStyle.None;
        Padding=new Padding(4,0,4,4);
        bar.Controls.Add(caption);
        caption.Paint+=(s,e)=>e.Graphics.DrawIcon(Icon,new Rectangle(11,8,18,18));
        caption.MouseDown+=(s,e)=>{
            if(e.Button!=MouseButtons.Left)return;
            if(e.Clicks>=2){SwitchSize();return;}
            if(WindowState==FormWindowState.Maximized){
                double pos=(double)e.X/Math.Max(1,Width);
                WindowState=FormWindowState.Normal;
                Location=new Point(Cursor.Position.X-(int)(Width*pos),Cursor.Position.Y-15);
            }
            ReleaseCapture();SendMessage(Handle,0xA1,(IntPtr)2,IntPtr.Zero);
        };
        WindowButton(new Button(),"\uE921","最小化","min",()=>WindowState=FormWindowState.Minimized);
        WindowButton(maxButton,"\uE922","最大化","max",SwitchSize);
        WindowButton(new Button(),"\uE8BB","关闭到托盘","close",Close);
        Controls.Add(bar);bar.SendToBack();Theme(false);
        Resize+=delegate{
            if(WindowState==FormWindowState.Minimized)return;
            bool isMaximized=WindowState==FormWindowState.Maximized;
            maxButton.Text=isMaximized?"\uE923":"\uE922";
            maxButton.AccessibleName=isMaximized?"还原":"最大化";
        };
    }
    const int WM_WINDOWPOSCHANGED=0x47, WM_NCCALCSIZE=0x83, WM_NCHITTEST=0x84, WM_NCPAINT=0x85, WM_NCACTIVATE=0x86;
    [StructLayout(LayoutKind.Sequential)]
    struct MinMaxInfo {
        public Point reserved, maxSize, maxPosition, minTrack, maxTrack;
    }
    const int WM_GETMINMAXINFO = 0x24;
    bool Borders(ref Message m){
        if(m.Msg==WM_GETMINMAXINFO && m.LParam!=IntPtr.Zero){
            base.WndProc(ref m);
            // Our client also paints the native resize frame. Keep those pixels
            // on screen for both Windows maximize commands and the title button.
            var screen=Screen.FromHandle(m.HWnd);
            var area=screen.WorkingArea;
            var info=(MinMaxInfo)Marshal.PtrToStructure(m.LParam,typeof(MinMaxInfo));
            info.maxPosition=new Point(area.Left-screen.Bounds.Left,area.Top-screen.Bounds.Top);
            info.maxSize=new Point(area.Width,area.Height);
            Marshal.StructureToPtr(info,m.LParam,false);
            m.Result=IntPtr.Zero;
            return true;
        }
        if(m.Msg==WM_WINDOWPOSCHANGED&&!applyingWindowPos){
            applyingWindowPos=true;
            try{base.WndProc(ref m);}
            finally{applyingWindowPos=false;}
            return true;
        }
        // Keep WS_THICKFRAME for native resizing and snapping. Our client owns the
        // entire frame, including on activation changes when USER32 would repaint it.
        if(m.Msg==WM_NCCALCSIZE||m.Msg==WM_NCPAINT){m.Result=IntPtr.Zero;return true;}
        if(m.Msg==WM_NCACTIVATE){m.LParam=new IntPtr(-1);return false;}
        if(m.Msg==WM_NCHITTEST&&WindowState==FormWindowState.Normal){
            Point p=PointToClient(Cursor.Position);
            int x=p.X<6?1:p.X>=Width-6?2:0, y=p.Y<6?1:p.Y>=Height-6?2:0;
            if(x+y>0){m.Result=(IntPtr)(y==1?12+x:y==2?15+x:9+x);return true;}
        }
        return false;
    }
#if !MUSE_VISUAL
    static string RequestPrefix(){
        // Different installations can use the same port. Do not give a file
        // requested from one of them to a different running installation.
        using(var sha=System.Security.Cryptography.SHA256.Create()){
            var bytes=System.Text.Encoding.UTF8.GetBytes(Root.ToUpperInvariant());
            return "open5-"+BitConverter.ToString(sha.ComputeHash(bytes),0,12)+"-";
        }
    }
    static bool DirectPending(){return Directory.GetFiles(profile,RequestPrefix()+"*.request").Length>0;}
    static void QueueFile(string[] args){
        foreach(var arg in args){
            if(arg.StartsWith("--")||(!File.Exists(arg)&&!Directory.Exists(arg)))continue;
            var f=Path.Combine(profile,RequestPrefix()+DateTime.UtcNow.Ticks+"-"+Guid.NewGuid().ToString("N"));
            File.WriteAllText(f+".tmp",Path.GetFullPath(arg));File.Move(f+".tmp",f+".request");break;
        }
    }
    void OpenPath(string p){
        if(!ready||quitting||String.IsNullOrEmpty(p))return;
        var core=view.CoreWebView2;
        Uri destination;
        if(core==null || !Uri.TryCreate(core.Source,UriKind.Absolute,out destination) ||
            destination.GetLeftPart(UriPartial.Authority)!=origin ||
            (destination.AbsolutePath!="/" && destination.AbsolutePath!="/index.html"))return;
        try{
            string path=Path.GetFullPath(p);
            if(path.StartsWith(@"\\") || path.IndexOf(':',2)>=0)throw new IOException();
            if(!initializing && (Directory.Exists(path) || System.Text.RegularExpressions.Regex.IsMatch(path,@"\.(md|markdown)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase))){
                Run("FreeRead.markdown("+Json.Serialize(path)+")");
                return;
            }
            if(!File.Exists(path) || !System.Text.RegularExpressions.Regex.IsMatch(path,@"\.(md|markdown|epub|mobi|azw3?|fb2(\.zip)?|fbz|cbz|pdf|docx?|docm|txt)$",System.Text.RegularExpressions.RegexOptions.IgnoreCase)){
                Run("FreeRead.error('请选择本机的 Markdown、电子书、PDF、Word 或 TXT 文件')");
                return;
            }
            // Only an Explorer argument or a real dropped file can grant this read-only handle.
            var h=core.Environment.CreateWebFileSystemFileHandle(path,CoreWebView2FileSystemHandlePermission.ReadOnly);
            core.PostWebMessageAsJson("{\"kind\":\"muse-file\"}",new System.Collections.Generic.List<object>{h});
        }catch(Exception ex){
            Note("文件交接未完成 · "+InitialLoad.Code(ex));
            Run("FreeRead.error('无法直接读取，请检查本机文件权限，或用 Ctrl+O 重新选择')");
        }
    }
    void Drain(){
        if(!ready)return;
        var requests=Directory.GetFiles(profile,RequestPrefix()+"*.request");
        Array.Sort(requests,StringComparer.Ordinal);
        foreach(string f in requests){
            try{
                bool recent=File.GetLastWriteTimeUtc(f)>DateTime.UtcNow.AddMinutes(-3);
                string path=recent?File.ReadAllText(f):null;
                File.Delete(f);if(recent)OpenPath(path);
            }
            catch(IOException e){Log(e.Message);}
        }
    }
#endif
    void Wake(){
        Reveal();
#if !MUSE_VISUAL
        Drain();
#endif
    }
#if !MUSE_VISUAL
    bool taskPending;
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();

    static bool ValidReadingRequest(string body){
        // The JSON-to-XML reader can stop at the first root. Require one complete string-only object.
        const string quoted=@"""(?>[^""\\\x00-\x1F]+|\\(?:[""\\/bfnrt]|u[0-9A-Fa-f]{4}))*""";
        const string ws=@"[ \t\r\n]*", member=quoted+ws+":"+ws+quoted+ws;
        if(!System.Text.RegularExpressions.Regex.IsMatch(body,@"\A"+ws+@"\{"+ws+member+
            "(?:,"+ws+member+@"){3}\}"+ws+@"\z"))return false;
        string to=null,text=null,thread=null,intent=null;
        try{
            using(var reader=System.Runtime.Serialization.Json.JsonReaderWriterFactory.CreateJsonReader(
                System.Text.Encoding.UTF8.GetBytes(body),new System.Xml.XmlDictionaryReaderQuotas{MaxDepth=4,MaxStringContentLength=18000})){
                if(!reader.Read()||reader.LocalName!="root"||reader.GetAttribute("type")!="object")return false;
                reader.ReadStartElement();
                while(reader.NodeType==System.Xml.XmlNodeType.Element){
                    if(reader.GetAttribute("type")!="string")return false;
                    switch(reader.LocalName){
                        case "to": if(to!=null)return false; to=reader.ReadElementContentAsString(); break;
                        case "text": if(text!=null)return false; text=reader.ReadElementContentAsString(); break;
                        case "thread": if(thread!=null)return false; thread=reader.ReadElementContentAsString(); break;
                        case "intent": if(intent!=null)return false; intent=reader.ReadElementContentAsString(); break;
                        default:return false;
                    }
                }
                reader.ReadEndElement();
                if(!reader.EOF)return false;
            }
        }catch(System.Xml.XmlException){return false;}
        if((to!="workbuddy" && to!="doubao")||text==null||text.Length>18000||thread==null)return false;
        if(thread.Length!=0){
            int count=new System.Globalization.StringInfo(thread).LengthInTextElements;
            if(count<2||count>48||thread[0]==' '||thread[thread.Length-1]==' '||
                !System.Text.RegularExpressions.Regex.IsMatch(thread,
                    @"\A(?:[A-Za-z0-9\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF〇·_ -]|[\uD840-\uD87A\uD880-\uD88C][\uDC00-\uDFFF]|\uD87B[\uDC00-\uDE5F]|\uD87E[\uDC00-\uDE1F]|\uD88D[\uDC00-\uDC7F])+\z"))return false;
        }
        if(intent=="verify")return to=="workbuddy" && thread.Length>0 && text.Length==0;
        if(intent=="zabu"){
            if(to!="workbuddy" || thread.Length==0)return false;
        }else if(intent!="ordinary" || (to=="workbuddy" && thread.Length!=0))return false;
        const string heading="【我的问题】\n", material="\n\n【阅读材料】\n";
        string normalized=text.Replace("\r\n","\n");
        if(!normalized.StartsWith(heading,StringComparison.Ordinal)||
            System.Text.RegularExpressions.Regex.IsMatch(normalized,@"[\x00-\x08\x0B-\x1F\x7F]"))return false;
        string question=normalized.Substring(heading.Length);
        int separator=question.IndexOf(material,StringComparison.Ordinal);
        if(separator>=0)question=question.Substring(0,separator);
        return !String.IsNullOrWhiteSpace(question) &&
            !System.Text.RegularExpressions.Regex.IsMatch(question,@"\A\s*【阅读材料】(?:\n|\z)");
    }

    // Only a fixed local helper, UTF-8 messages on stdin. No prompt in the command line.
    static string DispatchReading(string body,IntPtr sourceWindow){
        if(!ValidReadingRequest(body)||GetForegroundWindow()!=sourceWindow)return "idle";
        var path=Path.Combine(Root,"desktop","ReadingTask.ps1");
        if(!File.Exists(path))return "idle";
        var start=new System.Diagnostics.ProcessStartInfo{
            FileName=Path.Combine(Environment.SystemDirectory,@"WindowsPowerShell\v1.0\powershell.exe"),
            Arguments="-NoProfile -NonInteractive -STA -File \""+path+"\" -SourceWindow "+
                sourceWindow.ToInt64().ToString(System.Globalization.CultureInfo.InvariantCulture),
            UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,
            WindowStyle=System.Diagnostics.ProcessWindowStyle.Hidden};
        using(var proc=System.Diagnostics.Process.Start(start)){
            var bytes=System.Text.Encoding.UTF8.GetBytes(body);
            var write=proc.StandardInput.BaseStream.WriteAsync(bytes,0,bytes.Length);
            if(!write.Wait(6000)){try{proc.Kill();}catch{}return "idle";}
            proc.StandardInput.Close();
            // Bound cold start: shell -> sidebar -> selected thread -> receipt.
            if(!proc.WaitForExit(88000)){try{proc.Kill();}catch{}return "unknown";}
            string state=proc.StandardOutput.ReadToEnd().Trim();
            switch(state){
                case "idle": case "missing": case "busy": case "draft": case "unknown":
                case "matched": case "expert": case "submitted": case "unbound": case "occupied":return state;
                default:return "unknown";
            }
        }
    }
    async void ReadingTask(string body){
        if(!ready || quitting || body.Length>130000)return;
        int colon=body.IndexOf(':');
        Guid request;
        if(colon!=32||!Guid.TryParseExact(body.Substring(0,colon),"N",out request))return;
        var prefix="reading-result:"+request.ToString("N")+":";
        var sourceWindow=Handle;
        if(taskPending || GetForegroundWindow()!=sourceWindow){
            view.CoreWebView2.PostWebMessageAsString(prefix+(taskPending?"busy":"idle"));
            return;
        }
        taskPending=true;
        string result="unknown";
        try{
            result=await System.Threading.Tasks.Task.Run(()=>DispatchReading(body.Substring(colon+1),sourceWindow));
        }catch{result="unknown";}
        finally{
            taskPending=false;
            if(!quitting && ready && view.CoreWebView2!=null)
                view.CoreWebView2.PostWebMessageAsString(prefix+result);
        }
    }
#endif
#if !MUSE_VISUAL
    // Only an explicit Windows picker can stage a directory. Messages carry
    // opaque ids, never a caller-supplied path. Save only after confirmation.
    string pendingGrant, pendingFolder;
    long pendingBirth;
    bool ShelfPage(string source){
        Uri address;
        return !quitting && ready && !initializing && view!=null && view.CoreWebView2!=null &&
            Uri.TryCreate(source, UriKind.Absolute, out address) &&
            address.GetLeftPart(UriPartial.Authority)==origin &&
            (address.AbsolutePath=="/" || address.AbsolutePath=="/index.html");
    }
    static DirectoryInfo LocalShelfRoot(string path){
        if(String.IsNullOrWhiteSpace(path)||path.StartsWith(@"\\")||path.IndexOf(':',2)>=0)throw new IOException();
        var root=new DirectoryInfo(path);
        if(root.Parent==null || !String.Equals(path.TrimEnd('\\'),root.FullName.TrimEnd('\\'),StringComparison.OrdinalIgnoreCase))throw new IOException();
        var drive=new DriveInfo(root.Root.FullName).DriveType;
        if(drive!=DriveType.Fixed && drive!=DriveType.Removable)throw new IOException();
        for(var p=root;p!=null;p=p.Parent)if(!p.Exists || (p.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException();
        return root;
    }
    void PreviewShelfFolder(string chosen){
        if(!ShelfPage(view.CoreWebView2.Source))return;
        var core=view.CoreWebView2;
        pendingGrant=pendingFolder=null;
        try{
            if(chosen==null){core.PostWebMessageAsString("shelf:cancel");return;}
            var root=LocalShelfRoot(chosen);
            var dir=core.Environment.CreateWebFileSystemDirectoryHandle(root.FullName,CoreWebView2FileSystemHandlePermission.ReadOnly);
            pendingFolder=root.FullName;pendingBirth=root.CreationTimeUtc.Ticks;
            pendingGrant=Guid.NewGuid().ToString("N");
            core.PostWebMessageAsJson(Json.Serialize(new {kind="shelf:directory",grant=pendingGrant}),new System.Collections.Generic.List<object>{dir});
        }catch(Exception){core.PostWebMessageAsString("shelf:denied");}
    }
    void ShelfGrant(string key,string source){
        if(!ShelfPage(source)||!ShelfPage(view.CoreWebView2.Source))return;
        var fields=key.Split(':');
        Guid id;
        if(fields.Length!=3 || !Guid.TryParseExact(fields[2],"N",out id))return;
        var token=id.ToString("N");var op=fields[1];
        string file=Path.Combine(profile,"shelf-"+token+".link");
        var core=view.CoreWebView2;
        try{
            if(op=="keep"){
                if(pendingGrant!=token || pendingFolder==null)throw new IOException();
                using(var fs=new FileStream(file, FileMode.CreateNew,FileAccess.Write,FileShare.None))
                using(var writer=new BinaryWriter(fs)){
                    writer.Write(pendingBirth);writer.Write(pendingFolder);
                }
                pendingFolder=pendingGrant=null;
            }else if(op=="forget"){
                File.Delete(file);
            }else if(op=="restore"){
                long birth;string path;
                using(var reader=new BinaryReader(File.OpenRead(file))){birth=reader.ReadInt64();path=reader.ReadString();}
                var root=LocalShelfRoot(path);
                if(root.CreationTimeUtc.Ticks!=birth)throw new IOException();
                var dir=core.Environment.CreateWebFileSystemDirectoryHandle(root.FullName,CoreWebView2FileSystemHandlePermission.ReadOnly);
                core.PostWebMessageAsJson(Json.Serialize(new {kind="shelf:grant",grant=token,op=op,ok=true}),new System.Collections.Generic.List<object>{dir});return;
            }else return;
            core.PostWebMessageAsJson(Json.Serialize(new {kind="shelf:grant",grant=token,op=op,ok=true}));
        }catch(Exception){core.PostWebMessageAsJson(Json.Serialize(new {kind="shelf:grant",grant=token,op=op,ok=false}));}
    }
#endif
    void Native(string key,CoreWebView2WebMessageReceivedEventArgs e){
        if(key=="tone:dark"||key=="tone:light")Theme(key=="tone:light");
#if !MUSE_VISUAL
        if(key=="zabu:ready" && initializing){
            initializing=false;
            if(ready){Drain();BuildMenu();}
            return;
        }
        if(key!=null && key.StartsWith("reading-task:",StringComparison.Ordinal)){
            var address=new Uri(e.Source);
            if(address.AbsolutePath=="/"||address.AbsolutePath=="/index.html")ReadingTask(key.Substring(13));
            return;
        }
        if(key=="drop"&&e.AdditionalObjects!=null&&e.AdditionalObjects.Count>0){
            var f=e.AdditionalObjects[0] as CoreWebView2File;if(f!=null)OpenPath(f.Path);
        }
        if(key=="shelf:directory"){
            if(!ShelfPage(e.Source)||GetForegroundWindow()!=Handle)return;
            BeginInvoke(new Action(()=>{
                using(var picker=new FolderBrowserDialog{Description="选择要关联的本地文件夹 · 先预览，不移动文件",ShowNewFolderButton=false}){
                    var chosen=picker.ShowDialog(this)==DialogResult.OK?picker.SelectedPath:null;
                    if(!quitting && ready && view.CoreWebView2!=null)PreviewShelfFolder(chosen);
                }
            }));return;
        }
        if(key!=null && key.StartsWith("shelf:",StringComparison.Ordinal)){ShelfGrant(key,e.Source);return;}
        if(key=="zabu:folder"||key=="zabu:home"||key=="reading:folder"){
            var address=new Uri(e.Source);
            if((address.AbsolutePath!="/" && address.AbsolutePath!="/index.html")||!ready||quitting||GetForegroundWindow()!=Handle)return;
            BeginInvoke(new Action(()=>{
                using(var picker=new FolderBrowserDialog{
                    Description=key=="reading:folder"?"选择新收藏的存放目录（已有副本保持原位）":key=="zabu:home"?"选择空文件夹存放新馆":"选择资料文件夹（先查看，不移动）",
                    ShowNewFolderButton=key!="zabu:folder"}){
                    var folder=picker.ShowDialog(this)==DialogResult.OK?picker.SelectedPath:"";
                    if(!quitting && ready && view.CoreWebView2!=null)
                        view.CoreWebView2.PostWebMessageAsString(key+":"+folder);
                }
            }));
            return;
        }
        if(key=="pick:folder")using(var picker=new FolderBrowserDialog{Description="选择临时阅读目录",ShowNewFolderButton=false}){
            if(picker.ShowDialog(this)==DialogResult.OK)OpenPath(picker.SelectedPath);
        }
#endif
    }
}
