# Run with Windows PowerShell. This test compiles but never starts the desktop app.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'ReadingTask.ps1')
$project = Split-Path -Parent $PSScriptRoot
$scratch = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('muse-reading-' + [guid]::NewGuid().ToString('N')))
try {
    & (Join-Path $PSScriptRoot '编译.ps1') -OutputDirectory $scratch.FullName
    foreach ($dll in 'Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll') {
        $null = [Reflection.Assembly]::LoadFrom((Join-Path (Join-Path $project 'runtime') $dll))
    }
    $null = [Reflection.Assembly]::LoadWithPartialName('System.Windows.Forms')
    $assembly = [Reflection.Assembly]::Load([IO.File]::ReadAllBytes((Join-Path $scratch.FullName '灵感收藏馆.exe')))
    $validate = $assembly.GetType('Shelf').GetMethod('ValidReadingRequest',[Reflection.BindingFlags]'NonPublic,Static')
    Add-Type -AssemblyName WindowsBase
    Add-Type -TypeDefinition ([IO.File]::ReadAllText((Join-Path $PSScriptRoot 'ReadingControls.cs'))) -ReferencedAssemblies 'WindowsBase','Accessibility'

    $lf = [string][char]10
    $crlf = [string][char]13 + $lf
    $heading = '【我的问题】' + $lf
    $requestText = $heading + '问题 A  B？' + $lf + $lf + '【阅读材料】' + $lf + '保留  原文与末尾空格 '
    $title = '专题 · A_1-2'
    $cases = 0
    function Assert-Test($condition,[string]$label) {
        if (!$condition) { throw "Failed: $label" }
        $script:cases++
    }
    function Test-Packet($to,$text,$thread,[bool]$valid,$intent='') {
        if (!$intent) { $intent=if ($to -ceq 'workbuddy' -and $thread) {'zabu'} else {'ordinary'} }
        Test-Json (@{to=$to;text=$text;thread=$thread;intent=$intent} | ConvertTo-Json -Compress) $valid $text
    }
    function Test-Json([string]$json,[bool]$valid,$original) {
        $parsed = $null
        try { $parsed = Read-ReadingRequest $json } catch {}
        Assert-Test (($null -ne $parsed) -eq $valid) "PowerShell packet $script:cases"
        Assert-Test ($validate.Invoke($null,@($json)) -eq $valid) "host packet $script:cases"
        if ($valid) {
            Assert-Test ([string]::Equals($parsed.text,$original,[StringComparison]::Ordinal)) 'exact stdin content'
        }
    }

    Test-Packet 'workbuddy' $requestText $title $true
    Test-Packet 'workbuddy' $requestText '' $false 'zabu'
    Test-Packet 'workbuddy' $requestText $title $false 'ordinary'
    Test-Packet 'workbuddy' $requestText '' $true 'ordinary'
    Test-Packet 'workbuddy' $requestText $title $false 'verify'
    Test-Packet 'workbuddy' '' $title $true 'verify'
    Test-Packet 'workbuddy' '' '' $false 'verify'
    Test-Packet 'workbuddy' $requestText $title $false 'other'
    Test-Packet 'doubao' '' $title $false 'verify'
    Test-Packet 'doubao' $requestText $title $false 'zabu'
    Test-Packet 'doubao' $requestText $title $true 'ordinary'
    Test-Json '{"to":"workbuddy","text":"【我的问题】\n问题","thread":"专题"}' $false
    Test-Json '{"to":"workbuddy","text":"","thread":"专题","intent":"verify","intent":"zabu"}' $false
    Test-Packet 'doubao' ($heading + '只问问题') '' $true
    Test-Packet 'workbuddy' ($requestText.Replace($lf,$crlf)) 'Ab' $true
    Test-Packet 'workbuddy' ($heading + '问') ([char]::ConvertFromUtf32(0x20000) + '馆') $true
    Test-Packet 'workbuddy' ($heading + ('问' * (18000 - $heading.Length))) ('中' * 48) $true
    Test-Packet 'workbuddy' ($heading + ('问' * (18001 - $heading.Length))) '' $false
    foreach ($invalid in @('a',('中' * 49),' 前','后 ','AB/12',('A' + [char]9 + 'B'),('AB' + [char]10),14,$null)) {
        Test-Packet 'workbuddy' $requestText $invalid $false
    }
    Test-Packet 'WorkBuddy' $requestText '' $false
    Test-Packet 'other' $requestText '' $false
    Test-Packet 'workbuddy' ($heading + '  ' + $lf + $lf + '【阅读材料】' + $lf + '只有材料') '' $false
    Test-Packet 'workbuddy' ($heading + $lf + '【阅读材料】' + $lf + '只有材料') '' $false
    Test-Packet 'workbuddy' '书房阅读任务 · muse-zabu 材料结束' '' $false
    Test-Packet 'workbuddy' ($heading + '含' + [char]0 + '空字节') '' $false
    Test-Json '{"to":"workbuddy","text":"【我的问题】\n问题"}' $false
    Test-Json '{"to":"workbuddy","text":"【我的问题】\n问题","thread":"专题","thread":""}' $false
    Test-Json '{"to":"workbuddy","text":"【我的问题】\n问题","thread":"专题","\u0074hread":""}' $false
    Test-Json '{"to":"workbuddy","text":"【我的问题】\n问题","Thread":""}' $false
    Test-Json '{"to":"workbuddy","text":"【我的问题】\n问题","thread":""}{}' $false

    # These fixtures describe controls only. They never look up windows or use the clipboard.
    function New-TestControl($kind,$name,$bounds,$automationId='') {
        [pscustomobject]@{
            children=@()
            Current=[pscustomobject]@{
                ControlType=[pscustomobject]@{ ProgrammaticName="ControlType.$kind" }
                Name=$name; BoundingRectangle=$bounds; AutomationId=$automationId; Role=$kind
                IsOffscreen=$false; IsEnabled=$true; IsReadOnly=$false; HasKeyboardFocus=$true; Value=''
            }
        }
    }
    function Get-ReadingControls($scope,[string]$depth) { $scope.children }
    function Get-WorkBuddyPanel($window) {
        [pscustomobject]@{ frame=$window.Current.BoundingRectangle; document=$script:document; controls=$script:document.children }
    }
    function Test-Stop([string]$expected,[string]$label,[scriptblock]$action) {
        $state = 'passed'
        try { $null = & $action } catch { $state = $_.Exception.Message }
        Assert-Test ($state -ceq $expected) "$label (got $state)"
    }

    $frame = [Windows.Rect]::new(0,0,1200,900)
    $sidebar = [Windows.Rect]::new(10,90,200,30)
    $pageTop = [Windows.Rect]::new(260,30,200,30)
    $window = New-TestControl Window ($title + ' - 豆包工作') $frame
    $document = New-TestControl Document $window.Current.Name $frame
    $header = New-TestControl Text $title $pageTop
    $link = New-TestControl Hyperlink $title $sidebar 'conversation_123'
    $document.children = @($link,$header)
    Assert-Test ((Resolve-DoubaoThread $document $window $title).row -eq $link) 'Doubao agrees on title, link and heading'
    function Test-Unbound($name,[scriptblock]$resolve) {
        $result = 'resolved'
        try { $null = & $resolve } catch { $result = $_.Exception.Message }
        Assert-Test ($result -ceq 'unbound') $name
    }
    $document.children += New-TestControl Hyperlink $title $sidebar 'conversation_456'
    Test-Unbound 'Doubao duplicate link' { Resolve-DoubaoThread $document $window $title }
    $document.children = @($link,$header)
    $window.Current.Name = '另一个话题 - 豆包工作'
    Test-Unbound 'Doubao wrong active window despite a matching sidebar link' { Resolve-DoubaoThread $document $window $title }
    $window.Current.Name = $document.Current.Name
    $header.Current.BoundingRectangle = [Windows.Rect]::new(260,600,200,30)
    Test-Unbound 'Doubao same text deep in the conversation' { Resolve-DoubaoThread $document $window $title }
    $header.Current.BoundingRectangle = $pageTop

    $row = New-TestControl Button ($title + ' 刚刚') $sidebar
    $row.children = @((New-TestControl Text $title $sidebar),(New-TestControl Text '刚刚' $sidebar))
    $document.children = @($row,$header)
    Assert-Test ((Resolve-WorkBuddyThread (Get-WorkBuddyPanel $window) $header $title).row -eq $row) 'WorkBuddy agrees on sidebar label and active heading'
    $header.Current.Name = '另一任务'
    Test-Unbound 'WorkBuddy target exists but is not active' { Resolve-WorkBuddyThread (Get-WorkBuddyPanel $window) $header $title }
    $header.Current.Name = $title
    $document.children += $row
    Test-Unbound 'WorkBuddy duplicate sidebar label' { Resolve-WorkBuddyThread (Get-WorkBuddyPanel $window) $header $title }
    $document.children = @($row,$header)
    $row.Current.BoundingRectangle = [Windows.Rect]::new(610,480,50,36)
    Test-Unbound 'WorkBuddy other button with same text in body' { Resolve-WorkBuddyThread (Get-WorkBuddyPanel $window) $header $title }
    $row.Current.BoundingRectangle = $sidebar
    $row.children[0].Current.Name = $title+' 扩展'
    Test-Unbound 'No title prefix guessing' { Resolve-WorkBuddyThread (Get-WorkBuddyPanel $window) $header $title }
    $row.children[0].Current.Name = $title

    # Chromium exposes "更多操作" both above the editor and inside its toolbar.
    Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
    $request = @{ to='workbuddy'; thread=$title }
    $editor = New-TestControl Edit '' ([Windows.Rect]::new(310,570,510,82))
    $search = New-TestControl Button '对话内搜索' $pageTop
    $share = New-TestControl Button '分享' $pageTop
    $tab = New-TestControl TabItem '新建任务' $sidebar
    $more = New-TestControl MenuItem '更多操作' ([Windows.Rect]::new(330,660,38,20))
    $send = New-TestControl Button '发送' ([Windows.Rect]::new(820,658,42,24))
    $window.children = @($document)
    $send.Current.IsEnabled=$false
    $chat = @($tab,$row,$header,$search,$share,$more,$more,$editor,$more,$send)
    $new = @($tab,$row,(New-TestControl Button '创作文档' $pageTop),(New-TestControl Button '代码开发' $pageTop),$editor,$more,$send)
    $document.children = $chat
    $target = Get-WorkBuddyDestination $window $null
    Assert-Test ($target.binding.row -eq $row -and $target.composer.box -eq $editor) 'WorkBuddy menu item and matching editor'
    Confirm-WorkBuddyTarget $target
    Assert-WorkBuddyEmpty $target.composer
    $editor.Current.Value = '别动我的草稿'
    Test-Stop 'occupied' 'draft stops a submission even with a disabled button' { Assert-WorkBuddyEmpty $target.composer }
    Assert-Test ($editor.Current.Value -ceq '别动我的草稿') 'draft unchanged'
    $editor.Current.Value = ''
    $send.Current.IsEnabled = $true
    Test-Stop 'occupied' 'active button with empty editor does not prove empty' { Assert-WorkBuddyEmpty $target.composer }
    $send.Current.IsEnabled = $false
    $header.Current.Name='切换到其他标题'
    Test-Unbound 'WorkBuddy detects heading changes before paste' { Confirm-WorkBuddyTarget $target }
    $header.Current.Name=$title
    $row.Current.IsOffscreen=$true
    Test-Unbound 'Invisible sidebar row cannot be used' { Confirm-WorkBuddyTarget $target }
    $row.Current.IsOffscreen=$false
    $document.children=$new
    $page=Get-WorkBuddyDestination $window $null -AllowConversation -BeforeSwitch
    Assert-Test ($page.fresh -and $page.select -eq $row -and !$page.binding) 'launch page can select only the unique bound row'
    Test-Unbound 'switch failed; bound mode must not fall back to blank page' { Get-WorkBuddyDestination $window $null }
    $request.thread=''
    $blank=Get-WorkBuddyDestination $window $null
    Assert-Test ($blank.fresh -and !$blank.select -and !$blank.binding) 'unbound new page ready'
    Confirm-WorkBuddyTarget $blank
    $blank.welcome.Current.Name='已换页面'
    Test-Stop 'idle' 'stale new task recognition' { Confirm-WorkBuddyTarget $blank }
    $blank.welcome.Current.Name='创作文档'
    $document.children = @($tab,$row,$editor,$more,$send)
    Test-Stop 'idle' 'missing header is not a blank task' { Get-WorkBuddyDestination $window $null }
    $document.children = $chat
    Test-Stop 'idle' 'unbound requests must not type into active conversation' { Get-WorkBuddyDestination $window $null }
    $request.thread=$title
    $document.children += $editor
    $state = 'passed'
    try { $null = Get-WorkBuddyDestination $window $null } catch { $state = $_.Exception.Message }
    Assert-Test ($state -ceq 'idle') 'WorkBuddy ambiguous editor is rejected'
    $composer = [pscustomobject]@{ value=[pscustomobject]@{ Current=[pscustomobject]@{
        Value=([string][char]0xFEFF + ' 今天帮你做些什么？@ 添加上下文，/调用技能与指令')
    } } }
    Assert-Test (Test-ReadingEditorEmpty $composer) 'WorkBuddy known BOM and placeholder'
    foreach ($prefix in @('', ' ', $lf, $crlf, [string][char]0xA0)) {
        $composer.value.Current.Value = [string][char]0xFEFF + $prefix + '今天帮你做些什么？@ 添加上下文，/调用技能与指令'
        Assert-Test (Test-ReadingEditorEmpty $composer) 'known Chromium editor placeholder separators'
    }
    $composer.value.Current.Value += '还未发出'
    Assert-Test (!(Test-ReadingEditorEmpty $composer)) 'placeholder followed by a draft is not empty'
    $composer.value.Current.Value = '已有草稿'
    Assert-Test (!(Test-ReadingEditorEmpty $composer)) 'WorkBuddy draft stays occupied'
    $request.to = 'doubao'
    $range = [pscustomobject]@{ text='发消息或创建任务... / 使用技能 @ 添加资料' }
    $range | Add-Member ScriptMethod GetText { param($length) $this.text }
    $composer = [pscustomobject]@{ value=[pscustomobject]@{ DocumentRange=$range }; hasPlaceholder=$false }
    Assert-Test (Test-ReadingEditorEmpty $composer) 'Doubao ProseMirror TextPattern placeholder'
    $range.text = '已有草稿'
    Assert-Test (!(Test-ReadingEditorEmpty $composer)) 'Doubao draft stays occupied'

    # Fully simulated startup. No OS calls, no real windows/clipboard.
    $request=@{ to='workbuddy'; thread=$title }
    function Assert-ReadingWindow {}
    function Start-Sleep { param($Milliseconds) }
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $launched=$true
    $script:tries=0
    $script:activated=0
    $row | Add-Member ScriptMethod Invoke { $script:activated++; $script:document.children=$script:chat }
    function Get-WorkBuddyPanel($window) {
        $script:tries++
        if ($script:tries -eq 1) { throw 'idle' }
        [pscustomobject]@{ frame=$window.Current.BoundingRectangle; document=$script:document; controls=$script:document.children }
    }
    $document.children=$new
    $ready=Enter-WorkBuddyPanel $window
    Assert-Test ($ready.binding.row -eq $row -and $tries -eq 3 -and $activated -eq 1) 'cold startup waits then selects exactly once'
    $launched=$false
    $ready=Enter-WorkBuddyPanel $window
    Assert-Test ($ready.binding.row -eq $row -and $activated -eq 1) 'warm thread is reused without new task'
    Assert-Test ((Confirm-WorkBuddySubmit $window $ready) -eq 'submitted') 'empty input and disabled send button acknowledge acceptance'
    $editor.Current.Value='不可覆盖'
    Test-Stop 'occupied' 'no handoff on an active draft' { Enter-WorkBuddyPanel $window }
    Assert-Test ((Confirm-WorkBuddySubmit $window $ready) -eq 'unknown') 'nonempty draft never counts as accepted'
    $document.children=$new
    Test-Stop 'occupied' 'existing draft blocks even switching to bound conversation' { Enter-WorkBuddyPanel $window }
    Assert-Test ($activated -eq 1 -and $editor.Current.Value -eq '不可覆盖') 'occupied means no action'

    $editor.Current.Value=''
    $request.intent='zabu'
    $chip=New-TestControl Status '' ([Windows.Rect]::new(412,659,90,22))
    $badge=New-TestControl Text '藏书人' ([Windows.Rect]::new(420,660,70,20))
    $chip.children=@($badge)
    $privateChat=@($tab,$row,$header,$search,$share,$editor,$more,$chip,$send)
    $document.children=$chat
    Test-Stop 'expert' 'same title but no expert tag' { Get-WorkBuddyDestination $window $null }
    $document.children=@($chip)+$chat
    Test-Stop 'expert' 'message text cannot replace a composer badge' { Get-WorkBuddyDestination $window $null }
    $document.children=$privateChat
    $chip.children=@($badge,$badge)
    Test-Stop 'expert' 'ambiguous tag' { Get-WorkBuddyDestination $window $null }
    $chip.children=@($badge)
    $badge.Current.Name='其他专家'
    Test-Stop 'expert' 'another expert' { Get-WorkBuddyDestination $window $null }
    $badge.Current.Name='藏书人'
    $badge.Current.IsOffscreen=$true
    Test-Stop 'expert' 'invisible badge' { Get-WorkBuddyDestination $window $null }
    $badge.Current.IsOffscreen=$false
    $target=Get-WorkBuddyDestination $window $null
    Confirm-WorkBuddyTarget $target
    Assert-Test ($target.expert -eq $badge) 'one footer tag and heading'
    $badge.Current.BoundingRectangle=$pageTop
    Test-Stop 'expert' 'moved tag must stop before paste' { Confirm-WorkBuddyTarget $target }
    $badge.Current.BoundingRectangle=[Windows.Rect]::new(420,660,70,20)
    $request.intent='verify'
    $request.text=''
    Assert-Test ((Invoke-ReadingHandoff $request $window) -ceq 'matched') 'verify must exit before accessing clipboard, focusing or submitting'
    Assert-Test ($activated -eq 1 -and !$editor.Current.Value) 'probe neither navigated nor filled an editor'
    Write-Output "$cases assertions passed."
} finally {
    $resolved = (Resolve-Path -LiteralPath $scratch.FullName).Path
    $temp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
    if ($resolved.StartsWith($temp,[StringComparison]::OrdinalIgnoreCase) -and
        [IO.Path]::GetFileName($resolved) -match '\Amuse-reading-[a-f0-9]{32}\z') {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
