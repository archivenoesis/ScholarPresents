# Run with Windows PowerShell. File names come from the main process, never
# from interpolating a deck path into a command or invoking a file association.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$dir = $env:SCHOLAR_MOTION_DIR
function Check-Cancel {
  if(Test-Path -LiteralPath (Join-Path $dir 'cancel')) { throw 'cancelled' }
}
function Get-PowerPoint {
  # Some office suites register PowerPoint.Application and even report
  # Microsoft's product name. Check against the installed executable.
  $key = Get-Item 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\POWERPNT.EXE' -ErrorAction SilentlyContinue
  if(!$key) { throw 'missing' }
  $exe = $key.GetValue('').Trim('"')
  if([IO.Path]::GetFileName($exe) -ne 'POWERPNT.EXE' -or !(Test-Path -LiteralPath $exe)) { throw 'missing' }
  if(!(Get-Process POWERPNT -ErrorAction SilentlyContinue)) {
    Start-Process -FilePath $exe -ArgumentList '/AUTOMATION' -WindowStyle Hidden
  }
  for($i=0; $i -lt 80; $i++) {
    Check-Cancel
    try {
      $app = [Runtime.InteropServices.Marshal]::GetActiveObject('PowerPoint.Application')
      if((Join-Path $app.Path 'POWERPNT.EXE') -eq $exe) {
        [void]$app.Presentations.Count
        return $app
      }
      [void][Runtime.InteropServices.Marshal]::ReleaseComObject($app)
    } catch {}
    Start-Sleep -Milliseconds 250
  }
  throw 'unavailable'
}

# CreateVideo flattens page clicks. Give each click a quiet interval on
# the temporary copy, so the player can wait there for as long as needed.
# Resolve "with previous" and "after previous" within each click first.
function Set-ClickStops($slide) {
  $sequence = $slide.TimeLine.MainSequence
  $starts = New-Object 'Collections.Generic.List[double]'
  $stops = New-Object 'Collections.Generic.List[double]'
  $base = $end = 0.0
  foreach($effect in $sequence) {
    Check-Cancel
    $timing = $effect.Timing
    $trigger = [int]$timing.TriggerType
    $duration = [double]$timing.Duration
    $repeat = [double]$timing.RepeatCount
    # Unknown triggers and indefinite loops need PowerPoint's own timing.
    if($trigger -notin 1,2,3 -or $duration -lt 0 -or $repeat -lt 0) { return }
    if($trigger -eq 1) {
      $stops.Add([math]::Round($end + 0.25, 3))
      $base = $end + 0.4
    } elseif($trigger -eq 3) { $base = $end }
    $start = $base + [double]$timing.TriggerDelayTime
    $starts.Add($start)
    if($timing.AutoReverse -eq -1) { $duration *= 2 }
    $duration *= [math]::Max(1.0, $repeat)
    if($timing.RepeatDuration -gt 0) { $duration = [double]$timing.RepeatDuration }
    $end = [math]::Max($end, $start + $duration)
  }
  if(!$stops.Count -or $end -gt 3600) { return }
  for($i = $starts.Count; $i -gt 0; $i--) {
    Check-Cancel
    $timing = $sequence.Item($i).Timing
    $timing.TriggerType = 2
    $timing.TriggerDelayTime = $starts[$i-1]
  }
  $slide.SlideShowTransition.EntryEffect = 0
  $slide.SlideShowTransition.AdvanceOnTime = -1
  $slide.SlideShowTransition.AdvanceTime = $end + 0.6
  $stops.Add([math]::Round($end + 0.25, 3))
  return $stops
}

$pp = $deck = $null
try {
  $pp = Get-PowerPoint
  $security = $pp.AutomationSecurity
  try {
    $pp.AutomationSecurity = 3
    $deck = $pp.Presentations.Open($env:SCHOLAR_MOTION_FILE, -1, 0, 0)
  } finally { $pp.AutomationSecurity = $security }
  $count = [int]$env:SCHOLAR_MOTION_COUNT
  $all = $deck.Slides.Count -eq $count
  $targets = @{}
  $page = 0
  foreach($slide in $deck.Slides) {
    Check-Cancel
    if(!$all -and $slide.SlideShowTransition.Hidden -eq -1) { continue }
    $page++
    # Media play, pause and stop commands alone use the normal video controls.
    foreach($effect in $slide.TimeLine.MainSequence) {
      if([int]$effect.EffectType -notin 83,84,85) {
        $targets[$page] = $slide
        break
      }
    }
    $slide.SlideShowTransition.Hidden = -1
  }
  if($page -ne $count) { throw 'mismatch' }
  foreach($n in ($targets.Keys | Sort-Object)) {
    Check-Cancel
    Write-Output "slide $n"
    $slide = $targets[$n]
    $slide.SlideShowTransition.Hidden = 0
    $output = Join-Path $dir "$n.mp4"
    $stops = @(Set-ClickStops $slide)
    if($stops.Count) { Write-Output ("stops $n " + (ConvertTo-Json -InputObject $stops -Compress)) }
    $deck.CreateVideo($output, $true, 5, 1080, 30, 90)
    $deadline = (Get-Date).AddMinutes(10)
    do {
      Start-Sleep -Milliseconds 300
      Check-Cancel
      $status = [int]$deck.CreateVideoStatus
      if((Get-Date) -gt $deadline) { throw 'timeout' }
    } while($status -in 0,1,2)
    if($status -ne 3 -or !(Test-Path -LiteralPath $output)) { throw 'failed' }
    $slide.SlideShowTransition.Hidden = -1
  }
  Write-Output 'done'
} catch {
  $reason = $_.Exception.Message
  if($reason -notin 'missing','unavailable','mismatch','cancelled','timeout') { $reason='failed' }
  Write-Output "error $reason"
  exit 1
} finally {
  if($deck) {
    $deck.Saved = -1
    $deck.Close()
  }
  if($pp) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($pp) }
}
