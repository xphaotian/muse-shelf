using System;
using System.Drawing;
using System.Windows.Forms;
using System.Runtime.InteropServices;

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
    void Native(string key){
        if(key=="tone:dark"||key=="tone:light")Theme(key=="tone:light");
    }
}
