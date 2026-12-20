// WorkBuddy is a Chromium desktop app. Query the public Windows
// accessibility tree only, and stop at controls (never traverse chat text).
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Windows;
using Accessibility;

namespace Reading {
    public sealed class Wb {
        [DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h,int id,ref Guid iid,[MarshalAs(UnmanagedType.Interface)]out IAccessible client);
        [DllImport("oleacc.dll")] static extern int AccessibleChildren(IAccessible parent,int start,int count,[MarshalAs(UnmanagedType.LPArray,SizeParamIndex=2),Out] object[] children,out int obtained);
        [DllImport("user32.dll")] static extern IntPtr FindWindowEx(IntPtr parent,IntPtr after,string name,string title);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr handle);
        readonly IAccessible item;
        readonly IntPtr frame;
        readonly int role;
        Wb(IAccessible control,IntPtr handle){
            frame=handle;
            item=control;
            role=Convert.ToInt32(control.get_accRole(0));
        }
        static Wb Obtain(IntPtr handle){
            Guid iid=typeof(IAccessible).GUID;
            IAccessible a;
            int hr=AccessibleObjectFromWindow(handle,-4,ref iid,out a);
            if(hr!=0||a==null)throw new InvalidOperationException("idle");
            return new Wb(a,handle);
        }
        public static Wb FromHandle(IntPtr handle){return Obtain(handle);}
        public Wb Current { get {return this;} }
        public bool IsOffscreen {get{return (State & 0x18000)!=0;}}
        public bool IsEnabled {get{return (State & 1)==0;}}
        public bool IsReadOnly {get{return (State & 64)!=0;}}
        public bool HasKeyboardFocus {get{return (State & 4)!=0;}}
        int State {get{return Convert.ToInt32(item.get_accState(0));}}
        public string Name {get{return item.get_accName(0)??"";}}
        public string Value {get{return item.get_accValue(0);}}
        public string Role {get{
            switch(role){
                case 15:return "Document";
                case 23:return "Status";
                case 43:return "Button";
                case 42:return "Edit";
                case 37:return "TabItem";
                case 57:case 12:return "MenuItem";
                case 41:return "Text";
                default:return "";
            }
        }}
        public Rect BoundingRectangle {get{
            int left,top,width,height;
            item.accLocation(out left,out top,out width,out height,0);
            return new Rect(left,top,Math.Max(0,width),Math.Max(0,height));
        }}
        public void SetFocus(){item.accSelect(1,0);}
        public void Invoke(){item.accDoDefaultAction(0);}
        public static bool Same(Wb a,Wb b){return a!=null&&b!=null&&Object.ReferenceEquals(a.item,b.item);}
        public List<Wb> Visible(bool documents){
            var result=new List<Wb>();
            if(documents){
                for(IntPtr child=IntPtr.Zero;;){
                    child=FindWindowEx(frame,child,"Chrome_RenderWidgetHostHWND",null);
                    if(child==IntPtr.Zero)break;
                    if(!IsWindowVisible(child))continue;
                    var doc=Obtain(child);
                    if(doc.Role=="Document")result.Add(doc);
                    else foreach(var c in doc.Children())if(c.Role=="Document")result.Add(c);
                }
                if(result.Count==0){
                    int left=24;
                    Collect(result,0,ref left,true);
                }
            }else{
                int left=650;
                Collect(result,0,ref left,false);
            }
            return result;
        }
        public List<Wb> Controls(){
            var result=new List<Wb>();
            int left=15;
            Collect(result,0,ref left,false);
            return result;
        }
        void Collect(List<Wb> output,int depth,ref int left,bool documents){
            if(depth>42||--left<0)throw new InvalidOperationException("idle");
            // Skip the repeated groups in the scrollback, never the sidebar,
            // toolbar or composer. Do not request message names or values.
            var list=new List<Wb>(Children());
            if(!documents && depth>=12 && list.Count>4 && list.TrueForAll(c=>c.role==20))return;
            foreach(var child in list){
                int k=child.role;
                if(documents && k==15){output.Add(child);continue;}
                if(!documents && child.Role!="" && k!=15){output.Add(child);continue;}
                if(k==10||k==16||k==20||k==60||k==0||k==35||k==14||k==62){
                    child.Collect(output,depth+1,ref left,documents);
                }
            }
        }
        IEnumerable<Wb> Children(){
            int count=item.accChildCount;
            if(count>1500)throw new InvalidOperationException("idle");
            if(count<=0)yield break;
            var children=new object[count];
            int n;
            if(AccessibleChildren(item,0,count,children,out n)<0)throw new InvalidOperationException("idle");
            for(int i=0;i<n;i++){
                var child=children[i] as IAccessible;
                if(child!=null)yield return new Wb(child,frame);
            }
        }
    }
}
