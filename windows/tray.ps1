# Remote Office on Windows: unlocks with Windows Hello, shows the QR code, then lives by the clock.
# The server runs only while this does: it stops when its stdin closes.
# -SelfTest skips the lock, reads the server's first answers and exits (used by the automated tests).
param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
# the console is hidden, so a start-up error must be shown in a box or it is lost
trap {
    if ($SelfTest) { Write-Output "$_" } else { [void][System.Windows.Forms.MessageBox]::Show("$_", 'Remote Office') }
    exit 1
}
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
# the computer's language if it is one of ours, else English: the same texts the phone page uses
$all = Get-Content (Join-Path (Split-Path $PSScriptRoot) 'public\strings.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$lang = (Get-UICulture).TwoLetterISOLanguageName
if (-not $all.$lang) { $lang = 'en' }
function T($key, $value) { $all.$lang.$key.Replace('{0}', "$value") }
[System.Windows.Forms.Application]::EnableVisualStyles()

if (-not $SelfTest) {
    $why = & powershell.exe -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "$PSScriptRoot\unlock.ps1"
    if ($LASTEXITCODE -ne 0) {
        [void][System.Windows.Forms.MessageBox]::Show("$(T 'lockFailedWin')`n$why", 'Remote Office')
        exit 1
    }
}

# --- the window ---
$form = New-Object System.Windows.Forms.Form
$form.Text = 'Remote Office'
$form.FormBorderStyle = 'FixedSingle'
$form.MaximizeBox = $false
$form.StartPosition = 'CenterScreen'
$form.AutoSize = $true
$form.AutoSizeMode = 'GrowAndShrink'
$panel = New-Object System.Windows.Forms.FlowLayoutPanel
$panel.FlowDirection = 'TopDown'
$panel.WrapContents = $false
$panel.AutoSize = $true
$panel.AutoSizeMode = 'GrowAndShrink'
$panel.Padding = New-Object System.Windows.Forms.Padding 16
$status = New-Object System.Windows.Forms.Label
$status.AutoSize = $true
$status.MaximumSize = New-Object System.Drawing.Size 320, 0
$status.Text = T 'starting'
$picture = New-Object System.Windows.Forms.PictureBox
$picture.Size = New-Object System.Drawing.Size 300, 300
$picture.SizeMode = 'Zoom'
$picture.Visible = $false
$address = New-Object System.Windows.Forms.Label
$address.AutoSize = $true
$address.MaximumSize = New-Object System.Drawing.Size 320, 0
$again = New-Object System.Windows.Forms.Button
$again.Text = T 'newCode'
$again.AutoSize = $true
$firstButton = New-Object System.Windows.Forms.Button
$firstButton.Text = T 'firstPhone'
$firstButton.AutoSize = $true
$sendBox = New-Object System.Windows.Forms.CheckBox
$sendBox.Text = T 'allowSend'
$sendBox.AutoSize = $true
$sendBox.MaximumSize = New-Object System.Drawing.Size 320, 0
$sendBox.AutoCheck = $false # the server says what the state is
$panel.Controls.AddRange(@($status, $picture, $address, $again, $firstButton, $sendBox))
$form.Controls.Add($panel)
if ($lang -eq 'ar') { $form.RightToLeft = 'Yes'; $form.RightToLeftLayout = $true }

# --- the icon by the clock ---
$bitmap = New-Object System.Drawing.Bitmap 32, 32
$draw = [System.Drawing.Graphics]::FromImage($bitmap)
$draw.Clear([System.Drawing.Color]::FromArgb(17, 24, 39))
$amber = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(251, 191, 36))
$draw.FillRectangle($amber, 6, 7, 20, 13)
$draw.FillPolygon($amber, [System.Drawing.Point[]]@((New-Object System.Drawing.Point 9, 20), (New-Object System.Drawing.Point 16, 20), (New-Object System.Drawing.Point 9, 26)))
$draw.Dispose()
$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = [System.Drawing.Icon]::FromHandle($bitmap.GetHicon())
$tray.Text = 'Remote Office'
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$state = $menu.Items.Add((T 'waitingPhone'))
$state.Enabled = $false
[void]$menu.Items.Add('-')
$sendItem = $menu.Items.Add((T 'menuSend'))
$codeItem = $menu.Items.Add((T 'showCode'))
$firstItem = $menu.Items.Add((T 'firstPhone'))
$forgetItem = $menu.Items.Add((T 'forget'))
[void]$menu.Items.Add('-')
$quitItem = $menu.Items.Add((T 'quit'))
$tray.ContextMenuStrip = $menu
$tray.Visible = $true
# a left click opens the same menu as a right click
$openMenu = [System.Windows.Forms.NotifyIcon].GetMethod('ShowContextMenu', [System.Reflection.BindingFlags]'Instance, NonPublic')
$tray.add_MouseUp({ param($sender, $click) if ($click.Button -eq 'Left') { $openMenu.Invoke($tray, $null) } })

# --- the server ---
$start = New-Object System.Diagnostics.ProcessStartInfo
$start.FileName = (Get-Command node.exe).Source
$start.Arguments = '"{0}" app' -f (Join-Path (Split-Path $PSScriptRoot) 'server.js')
$start.UseShellExecute = $false
$start.RedirectStandardInput = $true
$start.RedirectStandardOutput = $true
$start.CreateNoWindow = $true
$start.EnvironmentVariables['RO_LANG'] = $lang
$start.StandardOutputEncoding = [System.Text.Encoding]::UTF8
$server = [System.Diagnostics.Process]::Start($start)

$script:sending = $false
$script:failed = $false
$script:quitting = $false

function Tell($command) {
    try { $server.StandardInput.WriteLine($command); $server.StandardInput.Flush() } catch {}
}
function Open-Window {
    if ($SelfTest) { return }
    $form.Show()
    $form.WindowState = 'Normal'
    $form.Activate()
}
# Hidden parts take no room: the window is only as tall as what it shows.
function Set-View($title, $image, $below) {
    $status.Text = $title
    $picture.Image = $image
    $picture.Visible = $null -ne $image
    $address.Text = $below
    $address.Visible = [bool]$below
}
function New-CodeImage($rows) {
    $size = 8
    $image = New-Object System.Drawing.Bitmap ($rows.Count * $size), ($rows.Count * $size)
    $g = [System.Drawing.Graphics]::FromImage($image)
    $g.Clear([System.Drawing.Color]::White)
    for ($y = 0; $y -lt $rows.Count; $y++) {
        for ($x = 0; $x -lt $rows.Count; $x++) {
            if ($rows[$y][$x] -eq [char]'1') { $g.FillRectangle([System.Drawing.Brushes]::Black, $x * $size, $y * $size, $size, $size) }
        }
    }
    $g.Dispose()
    $image
}
# One JSON object per line from `server.js app`.
function Receive($line) {
    $message = $line | ConvertFrom-Json
    switch ($message.type) {
        'qr' { # also after an address change: the phone must scan again
            $script:failed = $false
            $title = if ($message.first) { T 'scanFirst' } else { T 'scan' }
            $state.Text = T 'waitingPhone'
            $below = "$($message.address)`n$(T 'code' $message.code)"
            if ($message.fingerprint) { $below += "`n$(T 'fingerprint')`n$($message.fingerprint)" }
            Set-View $title (New-CodeImage $message.rows) $below
            Open-Window
        }
        'paired' {
            $state.Text = T 'connected'
            Set-View (T 'inTray') $null ''
            $hide.Start()
        }
        'send' {
            $script:sending = [bool]$message.on
            $sendBox.Checked = $script:sending
            $sendItem.Checked = $script:sending
            if ($message.why) { Set-View $message.why $null ''; Open-Window }
        }
        'expired' {
            $state.Text = T 'codeExpired'
            Set-View (T 'codeExpiredNew') $null ''
        }
        'error' {
            $script:failed = $true
            $state.Text = T 'problem'
            Set-View $message.text $null ''
            Open-Window
        }
    }
}
function Stop-All {
    $script:quitting = $true
    $tray.Visible = $false
    try { $server.StandardInput.Close() } catch {}
}

$toggle = { Tell $(if ($script:sending) { 'send off' } else { 'send on' }) }
$sendBox.add_Click($toggle)
$sendItem.add_Click($toggle)
$again.add_Click({ Tell 'qr' })
$codeItem.add_Click({ Tell 'qr'; Open-Window })
$firstButton.add_Click({ Tell 'first' })
$firstItem.add_Click({ Tell 'first'; Open-Window })
$forgetItem.add_Click({ Tell 'forget'; Open-Window })
$quitItem.add_Click({ Stop-All; [System.Windows.Forms.Application]::Exit() })
# closing the window only hides it; "Quit" in the icon's menu stops everything
$form.add_FormClosing({ param($sender, $closing) if (-not $script:quitting -and $closing.CloseReason -eq 'UserClosing') { $closing.Cancel = $true; $form.Hide() } })

$hide = New-Object System.Windows.Forms.Timer
$hide.Interval = 3000
$hide.add_Tick({ $hide.Stop(); if ($state.Text -eq (T 'connected')) { $form.Hide() } })

if ($SelfTest) {
    $seen = @{}
    while (-not ($seen['send'] -and ($seen['qr'] -or $seen['error']))) {
        $line = $server.StandardOutput.ReadLine()
        if ($null -eq $line) { throw 'the server ended early' }
        Receive $line
        $seen[($line | ConvertFrom-Json).type] = $true
    }
    if ($seen['qr'] -and $null -eq $picture.Image) { throw 'no QR code drawn' }
    Write-Output "ok: $($seen.Keys -join ', ')"
    Stop-All
    exit 0
}

# the server is read from the window's own thread, a few times a second
$script:pending = $server.StandardOutput.ReadLineAsync()
$reader = New-Object System.Windows.Forms.Timer
$reader.Interval = 200
$reader.add_Tick({
    while ($script:pending -and $script:pending.IsCompleted) {
        $line = $script:pending.Result
        if ($null -eq $line) {
            $script:pending = $null
            if (-not $script:failed) { $state.Text = T 'problem'; Set-View (T 'serverStopped') $null ''; Open-Window }
            break
        }
        $script:pending = $server.StandardOutput.ReadLineAsync()
        Receive $line
    }
})
$reader.Start()
Open-Window
[System.Windows.Forms.Application]::Run()
