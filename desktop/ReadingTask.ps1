param([long]$SourceWindow)

# The target window and its accessibility controls are the only automation surface.
function Read-ReadingRequest([string]$body) {
    if ($body.Length -gt 130000) { throw 'idle' }
    $quoted = '"(?>[^"\\\x00-\x1F]+|\\(?:["\\/bfnrt]|u[0-9A-Fa-f]{4}))*"'
    $ws = '[ \t\r\n]*'
    $member = $quoted + $ws + ':' + $ws + $quoted + $ws
    if ($body -cnotmatch ('\A' + $ws + '\{' + $ws + $member + '(?:,' + $ws + $member + '){3}\}' + $ws + '\z')) { throw 'idle' }
    Add-Type -AssemblyName System.Runtime.Serialization
    $fields = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
    $quotas = [Xml.XmlDictionaryReaderQuotas]::new()
    $quotas.MaxDepth = 4
    $quotas.MaxStringContentLength = 18000
    $reader = [Runtime.Serialization.Json.JsonReaderWriterFactory]::CreateJsonReader(
        [Text.Encoding]::UTF8.GetBytes($body), $quotas)
    try {
        if (!$reader.Read() -or $reader.LocalName -cne 'root' -or $reader.GetAttribute('type') -cne 'object') { throw 'idle' }
        $reader.ReadStartElement()
        while ($reader.NodeType -eq [Xml.XmlNodeType]::Element) {
            $key = $reader.LocalName
            if ($key -cnotin 'to','text','thread','intent' -or $fields.ContainsKey($key) -or $reader.GetAttribute('type') -cne 'string') {
                throw 'idle'
            }
            $fields.Add($key, $reader.ReadElementContentAsString())
        }
        $reader.ReadEndElement()
        if (!$reader.EOF -or $fields.Count -ne 4) { throw 'idle' }
    } finally {
        $reader.Dispose()
    }
    if ($fields['to'] -cnotin 'workbuddy','doubao' -or $fields['text'].Length -gt 18000) { throw 'idle' }
    $thread = $fields['thread']
    if ($thread.Length) {
        $count = [Globalization.StringInfo]::new($thread).LengthInTextElements
        if ($count -lt 2 -or $count -gt 48 -or $thread.StartsWith(' ') -or $thread.EndsWith(' ') -or
            $thread -cnotmatch '\A(?:[A-Za-z0-9\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF〇·_ -]|[\uD840-\uD87A\uD880-\uD88C][\uDC00-\uDFFF]|\uD87B[\uDC00-\uDE5F]|\uD87E[\uDC00-\uDE1F]|\uD88D[\uDC00-\uDC7F])+\z') { throw 'idle' }
    }
    $intent = $fields['intent']
    if ($intent -ceq 'verify') {
        if ($fields['to'] -cne 'workbuddy' -or !$thread.Length -or $fields['text'].Length) { throw 'idle' }
        return [pscustomobject]@{ to='workbuddy'; text=''; thread=$thread; intent=$intent }
    }
    if ($intent -ceq 'zabu') {
        if ($fields['to'] -cne 'workbuddy' -or !$thread.Length) { throw 'idle' }
    } elseif ($intent -cne 'ordinary' -or ($fields['to'] -ceq 'workbuddy' -and $thread.Length)) { throw 'idle' }
    $lf = [string][char]10
    $normalized = $fields['text'].Replace(([string][char]13 + $lf), $lf)
    $heading = '【我的问题】' + $lf
    if (!$normalized.StartsWith($heading,[StringComparison]::Ordinal) -or $normalized -match '[\x00-\x08\x0B-\x1F\x7F]') { throw 'idle' }
    $question = $normalized.Substring($heading.Length)
    $separator = $question.IndexOf(($lf + $lf + '【阅读材料】' + $lf),[StringComparison]::Ordinal)
    if ($separator -ge 0) { $question = $question.Substring(0,$separator) }
    if ([string]::IsNullOrWhiteSpace($question) -or $question -match '\A\s*【阅读材料】(?:\n|\z)') { throw 'idle' }
    [pscustomobject]@{ to=$fields['to']; text=$fields['text']; thread=$thread; intent=$intent }
}

function Initialize-ReadingUI {
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,WindowsBase,System.Windows.Forms
    Add-Type -Name Window -Namespace Reading -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int command);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point point);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern void mouse_event(uint flags,uint x,uint y,uint data,IntPtr extra);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool GetLastInputInfo(ref InputInfo info);
[System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref GuiInfo info);
struct Point { public int x, y; }
struct InputInfo { public uint size, time; }
struct GuiInfo {
    public int size, flags;
    public IntPtr active, focus, capture, menu, move, caret;
    public int left, top, right, bottom;
}
public static uint InputTime() {
    var info = new InputInfo { size = 8 };
    if (!GetLastInputInfo(ref info)) throw new InvalidOperationException();
    return info.time;
}
public static IntPtr Focus(IntPtr h) {
    var info = new GuiInfo { size = System.Runtime.InteropServices.Marshal.SizeOf(typeof(GuiInfo)) };
    return GetGUIThreadInfo(0, ref info) && info.active == h && (info.flags & 0x1e) == 0 &&
        info.menu == IntPtr.Zero && info.capture == IntPtr.Zero ? info.focus : IntPtr.Zero;
}
public static bool InputHeld() {
    foreach (int key in new[] { 1, 2, 4, 16, 17, 18, 91, 92 })
        if (GetAsyncKeyState(key) < 0) return true;
    return false;
}
public static bool Click(IntPtr h, int x, int y) {
    Point point;
    if (!GetCursorPos(out point) || point.x != x || point.y != y ||
        GetForegroundWindow() != h || InputHeld() || GetAncestor(WindowFromPoint(point),2) != h) return false;
    mouse_event(6,0,0,0,IntPtr.Zero);
    return true;
}
'@
    $null = [Reading.Window]::SetProcessDPIAware()
    if ($request.to -ceq 'workbuddy') {
        Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'ReadingControls.cs'))) -ReferencedAssemblies 'WindowsBase','Accessibility'
    }
}

function Find-ReadingWindows {
    $processes = @(Get-Process -Name $names -ErrorAction SilentlyContinue | Where-Object {
        $_.Path -and $_.Path.StartsWith($folder + '\',[StringComparison]::OrdinalIgnoreCase)
    })
    if (!$processes.Count) { return }
    foreach ($window in [System.Windows.Automation.AutomationElement]::RootElement.FindAll(
        [System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)) {
        $info = $window.Current
        if ($processes.Id -contains $info.ProcessId -and $info.ClassName -ceq 'Chrome_WidgetWin_1' -and
            $info.NativeWindowHandle -and (($info.BoundingRectangle.Width -gt 550 -and $info.BoundingRectangle.Height -gt 350) -or
            [Reading.Window]::IsIconic([IntPtr]$info.NativeWindowHandle))) {
            [pscustomobject]@{ handle=[IntPtr]$info.NativeWindowHandle; processId=$info.ProcessId }
        }
    }
}

function Assert-ReadingForeground([IntPtr]$window) {
    if ([Reading.Window]::GetForegroundWindow() -ne $window -or [Reading.Window]::InputHeld() -or
        [Reading.Window]::InputTime() -ne $inputTime) { throw 'idle' }
}

function Assert-ReadingWindow {
    Assert-ReadingForeground $handle
    [uint32]$owner = 0
    if ($process.HasExited -or ![Reading.Window]::GetWindowThreadProcessId($handle,[ref]$owner) -or $owner -ne $process.Id) { throw 'idle' }
}

function Same-ReadingElement($first,$second) {
    if ($request.to -ceq 'workbuddy') { return [Reading.Wb]::Same($first,$second) }
    $null -ne $first -and $null -ne $second -and
        [System.Windows.Automation.Automation]::Compare($first,$second)
}

function Get-ReadingControls($scope,[string]$depth) {
    if ($request.to -ceq 'workbuddy') {
        $scope.Controls()
        return
    }
    if ($depth -eq 'Children') {
        $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
        for ($element=$walker.GetFirstChild($scope); $element; $element=$walker.GetNextSibling($element)) {
            if (!$element.Current.IsOffscreen) { $element }
        }
        return
    }
    $treeScope = [System.Windows.Automation.TreeScope]$depth
    foreach ($element in $scope.FindAll($treeScope,[System.Windows.Automation.Condition]::TrueCondition)) {
        $info = $element.Current
        if (!$info.IsOffscreen -and $info.IsControlElement) { $element }
    }
}

function Test-ReadingSidebar($element,$window) {
    $area = $element.Current.BoundingRectangle
    $frame = $window.Current.BoundingRectangle
    !$area.IsEmpty -and !$frame.IsEmpty -and $area.Width -gt 0 -and $area.Height -gt 0 -and
        $area.Left -ge $frame.Left -and $area.Right -le ($frame.Left + $frame.Width * 0.45)
}

# WorkBuddy exposes its composer and sidebar through Windows accessibility.
# Never expand message text. Look up the composer once, then recheck live controls.
function Get-WorkBuddyPanel($window) {
    $docs = @($window.Visible($true) | Where-Object { $_.Current.Name -ceq 'WorkBuddy' })
    if ($docs.Count -ne 1) { throw 'idle' }
    $controls = @($docs[0].Visible($false))
    if (!$controls.Count) { throw 'idle' }
    [pscustomobject]@{ document=$docs[0]; controls=$controls; frame=$window.Current.BoundingRectangle }
}

function Get-WorkBuddyHeading($panel) {
    $frame = $panel.frame
    $search = @($panel.controls | Where-Object {
        $_.Current.Role -ceq 'Button' -and
        $_.Current.Name -ceq '对话内搜索' -and $_.Current.BoundingRectangle.Top -lt ($frame.Top + $frame.Height * 0.25)
    })
    if (!$search.Count) { return $null }
    if ($search.Count -ne 1) { throw 'idle' }
    $i = [array]::IndexOf($panel.controls,$search[0])
    if ($i -lt 1 -or $i+1 -ge $panel.controls.Count) { throw 'idle' }
    $title = $panel.controls[$i-1]
    $share = $panel.controls[$i+1]
    if (!$title -or !$share -or $title.Current.Role -cne 'Text' -or
        !$title.Current.Name -or $title.Current.IsOffscreen -or
        $title.Current.BoundingRectangle.Top -ge ($frame.Top + $frame.Height * 0.25) -or
        $share.Current.Role -cne 'Button' -or $share.Current.Name -cne '分享') { throw 'idle' }
    $title
}

function Get-WorkBuddyRow($panel,[string]$title) {
    $frame = $panel.frame
    $rows = @($panel.controls | Where-Object {
        if ($_.Current.Role -cne 'Button') { return $false }
        $caption = $_.Current.Name
        if ([string]::IsNullOrEmpty($caption)) { return $false }
        if (!$caption.StartsWith($title + ' ',[StringComparison]::Ordinal) -and
            ![string]::Equals($caption,$title,[StringComparison]::Ordinal)) { return $false }
        $r = $_.Current.BoundingRectangle
        !$r.IsEmpty -and $r.Width -gt 0 -and $r.Height -gt 0 -and $r.Left -ge $frame.Left -and
        $r.Right -le ($frame.Left + $frame.Width * 0.45)
    } | Where-Object {
        $labels = @(Get-ReadingControls $_ Children | Where-Object { $_.Current.Role -ceq 'Text' })
        $labels.Count -gt 0 -and [string]::Equals($labels[0].Current.Name,$title,[StringComparison]::Ordinal)
    })
    if ($rows.Count -ne 1) { throw 'unbound' }
    $rows[0]
}

function Resolve-WorkBuddyThread($panel,$heading,[string]$title) {
    $row = Get-WorkBuddyRow $panel $title
    if (!$heading -or ![string]::Equals($heading.Current.Name,$title,[StringComparison]::Ordinal) -or
        $heading.Current.BoundingRectangle.Left -lt $row.Current.BoundingRectangle.Right) { throw 'unbound' }
    $label = @(Get-ReadingControls $row Children | Where-Object { $_.Current.Role -ceq 'Text' })[0]
    [pscustomobject]@{ row=$row; heading=$heading; label=$label }
}

# Only the expert chip in the footer counts. Neither an assistant label in the
# message list nor the word "藏书人" in the title/composer can satisfy this.
function Get-WorkBuddyExpert($tail,$more,$send) {
    $inside=$false
    $labels = @(foreach ($item in $tail) {
        if ($item -eq $send) { break }
        if ($item -eq $more) { $inside=$true; continue }
        if (!$inside -or $item.Current.Role -cne 'Status' -or $item.Current.IsOffscreen) { continue }
        foreach ($c in @(Get-ReadingControls $item Children)) {
            if ($c.Current.Role -ceq 'Text' -and !$c.Current.IsOffscreen -and $c.Current.Name) { $c }
        }
    })
    if (!$labels.Count) { return $null }
    if ($labels.Count -ne 1 -or $labels[0].Current.Name -cne '藏书人') { throw 'expert' }
    $labels[0]
}

function Assert-WorkBuddyExpert($control,$send) {
    if (!$control -or $control.Current.Name -cne '藏书人' -or $control.Current.IsOffscreen) { throw 'expert' }
    $b=$control.Current.BoundingRectangle
    $r=$send.Current.BoundingRectangle
    if ($b.IsEmpty -or !$b.Width -or !$b.Height -or $b.Right -gt $r.Left -or
        $b.Bottom -le $r.Top -or $b.Top -ge $r.Bottom) { throw 'expert' }
}

function Get-WorkBuddyDestination($window,$binding,[switch]$AllowConversation,[switch]$BeforeSwitch) {
    $panel = Get-WorkBuddyPanel $window
    $document = $panel.document
    $controls = $panel.controls
    $frame = $panel.frame
    $heading = Get-WorkBuddyHeading $panel
    $current = $null
    $select = $null
    $newButton = $null
    $tabs = @($controls | Where-Object {
        $_.Current.Role -ceq 'TabItem' -and $_.Current.Name -ceq '新建任务' -and
        $_.Current.BoundingRectangle.Right -le ($frame.Left + $frame.Width * 0.45) -and
        $_.Current.BoundingRectangle.Bottom -lt ($frame.Top + $frame.Height * 0.35)
    })
    if ($tabs.Count -eq 1) { $newButton = $tabs[0] }
    # A missing header alone does not prove that this is an empty new task.
    $welcome = @(if (!$heading) { $controls | Where-Object {
        $_.Current.Role -ceq 'Button' -and
        $_.Current.Name -cin '创作文档','分析数据','代码开发','设计创意','生图生视频','制作PPT','深度研究'
    } })
    $fresh = !$heading -and $newButton -and $welcome.Count -ge 2
    if ($request.thread.Length) {
        if (!$heading -and !$fresh) { throw 'idle' }
        if ($BeforeSwitch -and ($fresh -or $heading) -and
            (!$heading -or ![string]::Equals($heading.Current.Name,$request.thread,[StringComparison]::Ordinal))) {
            $select = Get-WorkBuddyRow $panel $request.thread
        } else {
            $current = Resolve-WorkBuddyThread $panel $heading $request.thread
            if ($binding -and ![string]::Equals($binding.heading.Current.Name,$request.thread,[StringComparison]::Ordinal)) { throw 'unbound' }
        }
    } elseif (!$fresh -and !($AllowConversation -and $heading)) { throw 'idle' }
    $editors = @($controls | Where-Object {
        $_.Current.Role -ceq 'Edit' -and
        $_.Current.BoundingRectangle.Right -gt ($frame.Left + $frame.Width * 0.45)
    })
    $tail = if ($editors.Count -eq 1) { $controls | Select-Object -Skip ([array]::IndexOf($controls,$editors[0])+1) }
    $more = @($tail | Where-Object { $_.Current.Role -cin 'Button','MenuItem' -and $_.Current.Name -ceq '更多操作' })
    $send = @($tail | Where-Object { $_.Current.Role -ceq 'Button' -and $_.Current.Name -ceq '发送' })
    $stop = @($tail | Where-Object { $_.Current.Role -ceq 'Button' -and
        $_.Current.Name -cin '停止','停止生成','停止任务','停止回复','停止响应','停止运行','停止执行' })
    if ($editors.Count -ne 1 -or $editors[0].Current.IsOffscreen -or $more.Count -ne 1 -or
        $send.Count -gt 1 -or (!$send.Count -and !$stop.Count)) {
        if ($stop.Count) { throw 'occupied' }
        throw 'idle'
    }
    $value = $editors[0]
    $expert=$null
    if (!$stop.Count -and !$select -and ($current -or $fresh)) {
        $expert=Get-WorkBuddyExpert $tail $more[0] $send[0]
        if ($request.intent -cin 'zabu','verify') {
            Assert-WorkBuddyExpert $expert $send[0]
        } elseif ($fresh -and $expert) { throw 'expert' }
    }
    [pscustomobject]@{
        expert=$expert
        pane=[pscustomobject]@{ element=$document }
        composer=[pscustomobject]@{ box=$editors[0]; value=$value; send=$send[0]; busy=($stop.Count -ne 0) }
        binding=$current; select=$select; fresh=$fresh; newButton=$newButton; heading=$heading
        welcome=$welcome[0]; welcomeName=$welcome[0].Current.Name
    }
}

function Get-WorkBuddyValue($composer) {
    $value = $composer.value.Current.Value
    if ($null -eq $value) { throw 'idle' }
    if ($value.StartsWith([string][char]0xFEFF,[StringComparison]::Ordinal)) { return $value.Substring(1) }
    $value
}

function Test-WorkBuddyEmpty($composer) {
    $value = Get-WorkBuddyValue $composer
    [string]::Equals($value,'',[StringComparison]::Ordinal) -or
        $value -cmatch '\A(?:[ \u00a0]|\r?\n)?今天帮你做些什么[？?]@[ \u00a0]添加上下文，/调用技能与指令\z'
}

function Assert-WorkBuddyEmpty($composer) {
    if ($composer.busy -or !(Test-WorkBuddyEmpty $composer) -or
        ($composer.send -and $composer.send.Current.IsEnabled)) { throw 'occupied' }
    if (!$composer.box.Current.IsEnabled -or $composer.value.Current.IsReadOnly) { throw 'idle' }
}

function Resolve-DoubaoThread($document,$window,[string]$title) {
    try {
        $name = $title + ' - 豆包工作'
        if (![string]::Equals($window.Current.Name,$name,[StringComparison]::Ordinal) -or
            ![string]::Equals($document.Current.Name,$name,[StringComparison]::Ordinal)) { throw 'unbound' }
        $rows = @(Get-ReadingControls $document Descendants | Where-Object {
            $_.Current.ControlType.ProgrammaticName -ceq 'ControlType.Hyperlink' -and
            $_.Current.AutomationId -cmatch '\Aconversation_[0-9]+\z' -and
            [string]::Equals($_.Current.Name,$title,[StringComparison]::Ordinal) -and
            (Test-ReadingSidebar $_ $window)
        })
        if ($rows.Count -ne 1) { throw 'unbound' }
        $edge = $rows[0].Current.BoundingRectangle.Right
        $frame = $window.Current.BoundingRectangle
        $headings = @(Get-ReadingControls $document Descendants | Where-Object {
            $_.Current.ControlType.ProgrammaticName -ceq 'ControlType.Text' -and
            [string]::Equals($_.Current.Name,$title,[StringComparison]::Ordinal) -and
            $_.Current.BoundingRectangle.Left -ge $edge -and
            $_.Current.BoundingRectangle.Top -lt ($frame.Top + $frame.Height * 0.25)
        })
        if ($headings.Count -ne 1) { throw 'unbound' }
        [pscustomobject]@{ row=$rows[0]; id=$rows[0].Current.AutomationId }
    } catch { throw 'unbound' }
}

function Get-DoubaoDestination($window,$binding,[switch]$AllowConversation) {
    $title = $window.Current.Name
    $documents = @(Get-ReadingControls $window Descendants | Where-Object {
        $_.Current.ControlType.ProgrammaticName -ceq 'ControlType.Document' -and
        [string]::Equals($_.Current.Name,$title,[StringComparison]::Ordinal)
    })
    if ($documents.Count -ne 1) {
        if ($request.thread.Length) { throw 'unbound' }
        throw 'idle'
    }
    $document = $documents[0]
    $current = $null
    $isNew = $title -cin '豆包工作','新工作任务','新工作任务 - 豆包工作'
    if ($request.thread.Length) {
        $current = Resolve-DoubaoThread $document $window $request.thread
        if ($binding -and $binding.id -cne $current.id) { throw 'unbound' }
    } elseif (!$isNew) {
        $suffix = ' - 豆包工作'
        if (!$AllowConversation -or !$title.EndsWith($suffix,[StringComparison]::Ordinal)) { throw 'idle' }
        $current = Resolve-DoubaoThread $document $window $title.Substring(0,$title.Length-$suffix.Length)
    }
    $controls = @(Get-ReadingControls $document Descendants)
    $editors = @($controls | Where-Object {
        $_.Current.ClassName -clike 'tiptap ProseMirror*' -and !(Test-ReadingSidebar $_ $window)
    })
    if ($editors.Count -ne 1) { throw 'idle' }
    $box = $editors[0]
    $group = if ($box.Current.ControlType.ProgrammaticName -ceq 'ControlType.Group') {
        $box
    } else {
        [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($box)
    }
    $value = $null
    if (!$box.TryGetCurrentPattern([System.Windows.Automation.TextPattern]::Pattern,[ref]$value)) { throw 'idle' }
    $area = $box.Current.BoundingRectangle
    $stop = @($controls | Where-Object {
        $_.Current.ControlType.ProgrammaticName -ceq 'ControlType.Button' -and
        $_.Current.Name -cin '停止','停止生成','停止回答','停止任务','停止回复','停止响应' -and
        $_.Current.BoundingRectangle.Top -ge $area.Top -and !(Test-ReadingSidebar $_ $window)
    })
    $placeholders = @(if ($group -and $group.Current.ControlType.ProgrammaticName -ceq 'ControlType.Group') {
        Get-ReadingControls $group Descendants | Where-Object {
            $_.Current.ControlType.ProgrammaticName -ceq 'ControlType.Text' -and
            $_.Current.Name -cmatch '\A发消息或创建任务(?:[.…。 ]|[/／]|\z)'
        }
    })
    [pscustomobject]@{
        pane=[pscustomobject]@{ element=$document }
        composer=[pscustomobject]@{ box=$box; value=$value; busy=($stop.Count -ne 0); hasPlaceholder=($placeholders.Count -eq 1) }
        binding=$current
    }
}

function Get-ReadingClientDestination($window,$binding,[switch]$AllowConversation) {
    if ($request.to -ceq 'workbuddy') {
        Get-WorkBuddyDestination $window $binding -AllowConversation:$AllowConversation
    } else {
        Get-DoubaoDestination $window $binding -AllowConversation:$AllowConversation
    }
}

function Get-ReadingText($composer) {
    if ($request.to -ceq 'workbuddy') { return (Get-WorkBuddyValue $composer) }
    $composer.value.DocumentRange.GetText(-1)
}

function Test-ReadingEditorEmpty($composer) {
    if ($request.to -ceq 'workbuddy') { return (Test-WorkBuddyEmpty $composer) }
    $value = Get-ReadingText $composer
    ($value -creplace '\s','') -cmatch '\A发消息或创建任务[.…。]*[/／]?使用技能[@＠]?添加资料\z' -or
        ($composer.hasPlaceholder -and $value -cmatch '\A(?:\r?\n)?\z')
}

function Assert-ReadingClientEmpty($composer) {
    if ($request.to -ceq 'workbuddy') { Assert-WorkBuddyEmpty $composer; return }
    if ($composer.busy -or !(Test-ReadingEditorEmpty $composer)) { throw 'occupied' }
    if (!$composer.box.Current.IsEnabled) { throw 'idle' }
}

function Get-ReadingClickPoint($control) {
    $point = [Windows.Point]::new(0,0)
    if (!$control.TryGetClickablePoint([ref]$point)) {
        $rect = $control.Current.BoundingRectangle
        if ($rect.IsEmpty -or $rect.Width -lt 3 -or $rect.Height -lt 3) { throw 'idle' }
        $point = [Windows.Point]::new($rect.X + $rect.Width / 2,$rect.Y + $rect.Height / 2)
    }
    [Windows.Point]::new([int]$point.X,[int]$point.Y)
}

function Confirm-ReadingHit($control,$point) {
    $hit = [System.Windows.Automation.AutomationElement]::FromPoint($point)
    $walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
    while ($hit) {
        if (Same-ReadingElement $hit $control) { return }
        $hit = $walker.GetParent($hit)
    }
    throw 'idle'
}

function Assert-ReadingClientEditor($expected,$actual,[IntPtr]$nativeFocus) {
    $focused = Get-ReadingFocusedElement
    if (!(Same-ReadingElement $expected.pane.element $actual.pane.element) -or
        !(Same-ReadingElement $expected.composer.box $actual.composer.box) -or
        (!(Same-ReadingElement $actual.composer.box $focused) -and !$actual.composer.box.Current.HasKeyboardFocus)) { throw 'idle' }
    Assert-ReadingWindow
    if ($nativeFocus -eq [IntPtr]::Zero -or (Get-ReadingFocus) -ne $nativeFocus) { throw 'idle' }
}

# Retry only passive readiness checks. A launch, a tab switch, paste and
# submit are all single-shot; never fall back from a bound to a new chat.
function Wait-WorkBuddyPanel($window,[switch]$Initial) {
    $last = 'idle'
    $limit = if ($launched) { if ($Initial) { 45000 } else { 30000 } }
             elseif ($Initial) { 7500 } else { 11000 }
    $deadline = [Math]::Min(68000,$clock.ElapsedMilliseconds + $limit)
    do {
        Assert-ReadingWindow
        try {
            $panel = Get-WorkBuddyDestination $window $null -AllowConversation:$Initial -BeforeSwitch:$Initial
            Assert-ReadingClientEmpty $panel.composer
            Assert-ReadingWindow
            return $panel
        } catch {
            if ($_.Exception.Message -ceq 'occupied') { throw }
            if ($_.Exception.Message -ceq 'expert') {
                if ($Initial -and !$launched) { throw }
                $last = 'expert'
            }
            if ($_.Exception.Message -ceq 'unbound') { $last = 'unbound' }
            # A freshly mounted Chromium sidebar can invalidate a property in
            # the middle of enumeration. Throw away the entire passive snapshot.
            # Never retry an input, navigation, paste or submission.
            if ($_.Exception.Message -cnotin 'idle','unbound','expert' -and
                !($launched -and $_.Exception -is [System.Management.Automation.RuntimeException]) -and
                $_.Exception -isnot [System.Management.Automation.MethodInvocationException] -and
                $_.Exception -isnot [Runtime.InteropServices.COMException]) { throw }
        }
        Start-Sleep -Milliseconds $(if ($launched) { 470 } else { 220 })
    } while ($clock.ElapsedMilliseconds -lt $deadline)
    throw $last
}

function Enter-WorkBuddyPanel($window) {
    $start = Wait-WorkBuddyPanel $window -Initial
    if ($start.binding -or (!$request.thread.Length -and $start.fresh)) { return $start }
    $target = if ($request.thread.Length) { $start.select } else { $start.newButton }
    if (!$target -or !$target.Current.IsEnabled) { throw 'idle' }
    if ($target.Current.IsOffscreen) { throw 'idle' }
    if ($request.thread.Length) {
        $labels = @(Get-ReadingControls $target Children | Where-Object { $_.Current.Role -ceq 'Text' })
        if (!$labels.Count -or ![string]::Equals($labels[0].Current.Name,$request.thread,[StringComparison]::Ordinal)) { throw 'unbound' }
    } elseif ($target.Current.Name -cne '新建任务') { throw 'idle' }
    Assert-ReadingClientEmpty $start.composer
    Assert-ReadingWindow
    $target.Invoke()
    Start-Sleep -Milliseconds $(if ($launched) { 1250 } else { 300 })
    # Chromium can rebuild both sidebar and composer during navigation.
    # Require a new unique sidebar match AND the requested heading.
    Wait-WorkBuddyPanel $window
}

# Reuse live, verifiable controls while composing. A full search inside
# an active Chromium conversation on every keystroke can take many seconds.
function Confirm-WorkBuddyTarget($panel) {
    if ($panel.composer.box.Current.IsOffscreen -or !$panel.composer.box.Current.IsEnabled) { throw 'idle' }
    if ($request.thread.Length) {
        if ($request.intent -cin 'zabu','verify') { Assert-WorkBuddyExpert $panel.expert $panel.composer.send }
        $binding = $panel.binding
        if (!$binding -or $binding.heading.Current.IsOffscreen -or $binding.row.Current.IsOffscreen -or
            ![string]::Equals($binding.heading.Current.Name,$request.thread,[StringComparison]::Ordinal) -or
            ![string]::Equals($binding.label.Current.Name,$request.thread,[StringComparison]::Ordinal)) { throw 'unbound' }
    } elseif (!$panel.fresh -or $panel.newButton.Current.IsOffscreen -or $panel.welcome.Current.IsOffscreen -or
              $panel.welcome.Current.Name -cne $panel.welcomeName) { throw 'idle' }
}

function Get-CurrentEditor($window,$start) {
    if ($request.to -ceq 'workbuddy') {
        Confirm-WorkBuddyTarget $start
        return $start
    }
    Get-ReadingClientDestination $window $start.binding
}

# Success means that the client accepted the message, not that the AI replied.
# Do not inspect conversation text or infer success merely from a click.
function Confirm-WorkBuddySubmit($window,$checked) {
    $bound = $request.thread.Length -ne 0
    for ($i=0; $i -lt 8; $i++) {
        Start-Sleep -Milliseconds 140
        if ($bound) {
            try {
                Confirm-WorkBuddyTarget $checked
                $send = $checked.composer.send.Current
                if ((Test-WorkBuddyEmpty $checked.composer) -and
                    ($send.Name -cin '停止','停止生成','停止任务','停止回复','停止响应','停止运行','停止执行' -or
                    ($send.Name -ceq '发送' -and !$send.IsEnabled))) { return 'submitted' }
                continue
            } catch {
                if ($_.Exception.Message -ceq 'unbound') { return 'unknown' }
            }
        }
        break
    }
    # New tasks replace the composer, and some builds replace the Send control.
    for ($i=0; $i -lt 2 -and $clock.ElapsedMilliseconds -lt 77500; $i++) {
        Start-Sleep -Milliseconds 320
        try {
            $after = Get-WorkBuddyDestination $window $checked.binding -AllowConversation
            if ($after.heading -and (Test-WorkBuddyEmpty $after.composer) -and
                (!$bound -or $after.composer.busy -or ($after.composer.send -and !$after.composer.send.Current.IsEnabled))) {
                return 'submitted'
            }
        } catch { if ($_.Exception.Message -ceq 'unbound') { return 'unknown' } }
    }
    return 'unknown'
}

function Invoke-ReadingHandoff($request,$window) {
    $phase = 'idle'
    $inputTime = $inputTime
    try {
        $bound = $request.thread.Length -ne 0
        $workBuddy = $request.to -ceq 'workbuddy'
        if ($workBuddy) {
            $start = Enter-WorkBuddyPanel $window
            if ($request.intent -ceq 'verify') {
                Confirm-WorkBuddyTarget $start
                Assert-ReadingWindow
                return 'matched'
            }
        } else {
            $start = Get-ReadingClientDestination $window $null -AllowConversation
            Assert-ReadingClientEmpty $start.composer
        }
        if (!$bound -and !$workBuddy) {
            $previous = $start
            Open-ReadingNew $window $previous ([ref]$inputTime)
            Start-Sleep -Milliseconds 350
            $start = Get-ReadingClientDestination $window $null
            Assert-ReadingClientEmpty $start.composer
        }
        $binding = $start.binding
        # Leave headroom for a verified paste and receipt, even after cold start.
        if ($workBuddy -and $clock.ElapsedMilliseconds -ge 70000) { throw 'idle' }
        Assert-ReadingWindow
        try { $start.composer.box.SetFocus() } catch {}
        Start-Sleep -Milliseconds 100
        if (!(Same-ReadingElement $start.composer.box (Get-ReadingFocusedElement)) -and
            !$start.composer.box.Current.HasKeyboardFocus) {
            if ($workBuddy) { throw 'idle' }
            $point = Get-ReadingClickPoint $start.composer.box
            Assert-ReadingWindow
            if (![Reading.Window]::SetCursorPos([int]$point.X,[int]$point.Y)) { throw 'idle' }
            $inputTime = [Reading.Window]::InputTime()
            $live = Get-CurrentEditor $window $start
            if (!(Same-ReadingElement $start.composer.box $live.composer.box)) { throw 'idle' }
            Assert-ReadingClientEmpty $live.composer
            Confirm-ReadingHit $live.composer.box $point
            Assert-ReadingWindow
            if (![Reading.Window]::Click($handle,[int]$point.X,[int]$point.Y)) { throw 'idle' }
            $inputTime = [Reading.Window]::InputTime()
            Start-Sleep -Milliseconds 100
        }
        $nativeFocus = Get-ReadingFocus
        $live = Get-CurrentEditor $window $start
        Assert-ReadingClientEditor $start $live $nativeFocus
        Assert-ReadingClientEmpty $live.composer
        [Windows.Forms.Clipboard]::SetText($request.text,[Windows.Forms.TextDataFormat]::UnicodeText)
        $live = Get-CurrentEditor $window $start
        Assert-ReadingClientEmpty $live.composer
        if (![string]::Equals([Windows.Forms.Clipboard]::GetText([Windows.Forms.TextDataFormat]::UnicodeText),
            $request.text,[StringComparison]::Ordinal)) { throw 'idle' }
        $lf = [string][char]10
        $crlf = [string][char]13 + $lf
        $documentNewline = !$workBuddy -and (Get-ReadingText $live.composer).EndsWith($lf,[StringComparison]::Ordinal)
        Assert-ReadingClientEditor $start $live $nativeFocus
        $phase = 'unknown'
        [Windows.Forms.SendKeys]::SendWait('^v')
        $inputTime = [Reading.Window]::InputTime()

        $expected = $request.text.Replace($crlf,$lf)
        for ($i=0; $i -lt 8; $i++) {
            Start-Sleep -Milliseconds 160
            $live = Get-CurrentEditor $window $start
            Assert-ReadingClientEditor $start $live $nativeFocus
            $actual = (Get-ReadingText $live.composer).Replace($crlf,$lf)
            if ([string]::Equals($actual,$expected,[StringComparison]::Ordinal) -or
                ($documentNewline -and [string]::Equals($actual,$expected + $lf,[StringComparison]::Ordinal))) {
                $phase = 'draft'
                if (!$workBuddy -or $live.composer.busy -or ($live.composer.send -and $live.composer.send.Current.IsEnabled)) { break }
            } else {
                $phase = 'unknown'
            }
        }
        if ($phase -ne 'draft' -or $live.composer.busy -or
            ($workBuddy -and (!$live.composer.send -or !$live.composer.send.Current.IsEnabled))) { return $phase }

        $checked = Get-CurrentEditor $window $start
        $actual = (Get-ReadingText $checked.composer).Replace($crlf,$lf)
        if ($checked.composer.busy -or
            ($workBuddy -and (!(Same-ReadingElement $checked.composer.send $live.composer.send) -or
            $checked.composer.send.Current.Name -cne '发送' -or $checked.composer.send.Current.IsOffscreen -or
            !$checked.composer.send.Current.IsEnabled)) -or
            (![string]::Equals($actual,$expected,[StringComparison]::Ordinal) -and
             (!$documentNewline -or ![string]::Equals($actual,$expected + $lf,[StringComparison]::Ordinal)))) {
            return 'unknown'
        }
        Assert-ReadingClientEditor $start $checked $nativeFocus
        $phase = 'unknown'
        if (!$workBuddy) {
            [Windows.Forms.SendKeys]::SendWait('{ENTER}')
            $inputTime = [Reading.Window]::InputTime()
        } else {
            $checked.composer.send.Invoke()
        }

        if ($workBuddy) { return Confirm-WorkBuddySubmit $window $checked }
        $busyObserved = $false
        for ($i=0; $i -lt 6; $i++) {
            Start-Sleep -Milliseconds 250
            Assert-ReadingWindow
            try { $after = Get-ReadingClientDestination $window $binding -AllowConversation }
            catch {
                if ($_.Exception.Message -ceq 'unbound' -and $bound) { return 'unknown' }
                continue
            }
            if ($bound -and !(Same-ReadingElement $after.pane.element $start.pane.element)) { return 'unknown' }
            $busyObserved = $busyObserved -or $after.composer.busy
            if ((Test-ReadingEditorEmpty $after.composer) -and
                ($busyObserved -or (!$bound -and $after.binding))) { return 'submitted' }
        }
        return 'unknown'
    } catch {
        if ($phase -eq 'idle' -and $_.Exception.Message -cin 'unbound','occupied','expert') { return $_.Exception.Message }
        return $phase
    }
}

function Find-ReadingNewButton($window) {
    $name = '新工作任务'
    $kind = 'ControlType.Text'
    $frame = $window.Current.BoundingRectangle
    $buttons = @(Get-ReadingControls $window Descendants | Where-Object {
        $_.Current.ControlType.ProgrammaticName -ceq $kind -and
        $_.Current.Name -ceq $name -and
        (Test-ReadingSidebar $_ $window) -and
        $_.Current.BoundingRectangle.Bottom -lt ($frame.Top + $frame.Height * 0.35)
    })
    if ($buttons.Count -eq 1 -and $buttons[0].Current.IsEnabled) { $buttons[0] }
}

function Open-ReadingNew($window,$previous,[ref]$lastInput) {
    $button = Find-ReadingNewButton $window
    if (!$button) { throw 'idle' }
    $action = $null
    $live = Get-ReadingClientDestination $window $null -AllowConversation
    if (!(Same-ReadingElement $live.pane.element $previous.pane.element) -or
        !(Same-ReadingElement $live.composer.box $previous.composer.box)) { throw 'idle' }
    Assert-ReadingClientEmpty $live.composer
    Assert-ReadingWindow
    if ($button.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$action)) {
        $action.Invoke()
    } elseif ($lastInput) {
        $point = Get-ReadingClickPoint $button
        Assert-ReadingWindow
        if (![Reading.Window]::SetCursorPos([int]$point.X,[int]$point.Y)) { throw 'idle' }
        $inputTime = [Reading.Window]::InputTime()
        $lastInput.Value = $inputTime
        Confirm-ReadingHit $button $point
        Assert-ReadingWindow
        if (![Reading.Window]::Click($handle,[int]$point.X,[int]$point.Y)) { throw 'idle' }
        $lastInput.Value = [Reading.Window]::InputTime()
    } else {
        throw 'idle'
    }
}

function Get-ReadingFocus { [Reading.Window]::Focus($handle) }
function Get-ReadingFocusedElement {
    if ($request.to -ceq 'workbuddy') { return $null }
    [System.Windows.Automation.AutomationElement]::FocusedElement
}

function Invoke-ReadingTask($request,[IntPtr]$source) {
    try {
        Initialize-ReadingUI
        $inputTime = [Reading.Window]::InputTime()
        Assert-ReadingForeground $source
        if ($request.to -ceq 'workbuddy') {
            $folder = Join-Path $env:LOCALAPPDATA 'Programs\WorkBuddy'
            $exe = Join-Path $folder 'WorkBuddy.exe'
            $names = @('WorkBuddy','WorkBuddy-app')
        } else {
            $folder = Join-Path $env:LOCALAPPDATA 'DoubaoWork\Application'
            $exe = Join-Path $folder 'DoubaoWork.exe'
            $names = @('DoubaoWork')
        }
        $clock = [Diagnostics.Stopwatch]::StartNew()
        $windowLimit = if ($request.to -ceq 'workbuddy') { 25000 } else { 16500 }
        $windows = @(Find-ReadingWindows)
        $bound = $request.thread.Length -ne 0
        $launched = !$windows.Count
        if ($launched) {
            if (!(Test-Path -LiteralPath $exe -PathType Leaf)) { return 'missing' }
            if ($bound -and $request.to -cne 'workbuddy') { return 'unbound' }
            Assert-ReadingForeground $source
            # The destination is the user-requested desktop client, not a background helper.
            Start-Process -FilePath $exe -WindowStyle Normal
            do {
                if ([Reading.Window]::InputHeld()) { return 'idle' }
                Start-Sleep -Milliseconds 360
                $windows = @(Find-ReadingWindows)
            } while (!$windows.Count -and $clock.ElapsedMilliseconds -lt $windowLimit)
        }
        if ($windows.Count -ne 1) { if ($bound) { return 'unbound' }; return 'idle' }
        $handle = $windows[0].handle
        $process = Get-Process -Id $windows[0].processId
        if ([Reading.Window]::GetForegroundWindow() -ne $handle -or [Reading.Window]::IsIconic($handle)) {
            if ([Reading.Window]::GetForegroundWindow() -ne $source -and
                [Reading.Window]::GetForegroundWindow() -ne $handle) { return 'idle' }
            if ([Reading.Window]::IsIconic($handle)) { $null = [Reading.Window]::ShowWindow($handle,9) }
            $null = [Reading.Window]::SetForegroundWindow($handle)
            Start-Sleep -Milliseconds 250
        }
        $inputTime = [Reading.Window]::InputTime()
        Assert-ReadingWindow
        $window = if ($request.to -ceq 'workbuddy') { [Reading.Wb]::FromHandle($handle) }
            else { [System.Windows.Automation.AutomationElement]::FromHandle($handle) }
        Invoke-ReadingHandoff $request $window
    } catch {
        return 'idle'
    }
}

if ($MyInvocation.InvocationName -ne '.') {
    $ErrorActionPreference = 'Stop'
    $result = 'idle'
    if ($SourceWindow) {
        try {
            [Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
            $request = Read-ReadingRequest ([Console]::In.ReadToEnd())
            $result = Invoke-ReadingTask $request ([IntPtr]$SourceWindow)
        } catch {}
    }
    [Console]::WriteLine($result)
}
