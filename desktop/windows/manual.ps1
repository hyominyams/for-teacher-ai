[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$promptText = [Console]::In.ReadToEnd()
Add-Type -AssemblyName System.Windows.Forms
$form = New-Object Windows.Forms.Form
$form.Text = 'ForTeacher AI · Claude Code'
$form.Width = 700
$form.Height = 570
$form.StartPosition = 'CenterScreen'
$form.Font = New-Object Drawing.Font('Malgun Gothic', 10)
$layout = New-Object Windows.Forms.TableLayoutPanel
$layout.Dock = 'Fill'
$layout.Padding = 12
$layout.ColumnCount = 1
$form.Controls.Add($layout)
function Add-Label($text) {
  $label = New-Object Windows.Forms.Label
  $label.AutoSize = $true
  $label.Text = $text
  $layout.Controls.Add($label)
}
function Add-TextBox {
  $box = New-Object Windows.Forms.TextBox
  $box.Multiline = $true
  $box.ScrollBars = 'Vertical'
  $box.Dock = 'Fill'
  $layout.Controls.Add($box)
  return $box
}
Add-Label '아래 요청을 복사해 본인의 Claude Code에서 실행하세요.'
$request = Add-TextBox
$request.ReadOnly = $true
$request.Text = $promptText
$open = New-Object Windows.Forms.Button
$open.Text = '요청 복사 후 Claude Code 열기'
$open.AutoSize = $true
$open.Add_Click({
  try {
    [Windows.Forms.Clipboard]::SetText($request.Text)
    $shortcut = Join-Path ([Environment]::GetFolderPath('Programs')) '포티처AI\포티처AI Claude Code.lnk'
    if ($env:FORTEACHER_MODEL -or $env:FORTEACHER_EFFORT) {
      Start-Process -FilePath $env:ComSpec -ArgumentList '/d /k ""%FORTEACHER_LOGIN_SCRIPT%" claude"' -ErrorAction Stop
    } else {
      Start-Process -FilePath $shortcut -ErrorAction Stop
    }
  } catch {
    [void][Windows.Forms.MessageBox]::Show('요청을 직접 복사한 뒤 시작 메뉴에서 Claude Code를 열어주세요.')
  }
})
$layout.Controls.Add($open)
Add-Label 'Claude Code에 요청을 붙여넣고 실행한 뒤, 최종 답변을 여기에 붙여넣으세요.'
$answer = Add-TextBox
$ok = New-Object Windows.Forms.Button
$ok.Text = '결과 적용'
$ok.AutoSize = $true
$ok.Add_Click({ if ($answer.Text.Trim()) { $form.DialogResult = 'OK' } })
$layout.Controls.Add($ok)
foreach ($size in @(0,50,0,0,50,0)) {
  $style = New-Object Windows.Forms.RowStyle
  if ($size) { $style.SizeType = 'Percent'; $style.Height = $size } else { $style.SizeType = 'AutoSize' }
  [void]$layout.RowStyles.Add($style)
}
if ($form.ShowDialog() -eq 'OK') { [Console]::Write($answer.Text) } else { exit 1 }
