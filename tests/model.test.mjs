import test from 'node:test'
import assert from 'node:assert/strict'
import { SessionClock, cameraBox, keptRanges, remapMarkers, mark, normalizeCuts, timecode } from '../shared/model.mjs'

test('clock excludes all pauses, including a pause at the start', () => {
  let now = 0
  const clock = new SessionClock(() => now)
  clock.pause()
  now += 2200
  assert.equal(clock.elapsed,0)
  clock.resume()
  now += 1000
  clock.pause()
  now += 20000
  clock.pause()
  assert.equal(clock.elapsed,1)
  clock.resume()
  now += 550
  assert.equal(clock.elapsed,1.55)
})

test('dragging and resizing remain inside the preview with the right aspect ratio', () => {
  for (const circle of [false,true]) {
    for (const p of [-5,-.1,0,.5,.99,2]) {
      const {x,y,width,height} = cameraBox({x:p,y:p,width:p},circle)
      assert(x>=0 && y>=0 && width>0 && height>0)
      assert(x+width<=1 && y+height<=1)
      assert(Math.abs(width*16/(height*9) - (circle ? 1 : 4/3)) < 1e-6)
    }
  }
})

const slides = [1,2,1,3].map((slide,time)=>({slide,time}))
test('markers preserve repeat visits, ignoring a repaint of the same slide', () => {
  const marks = []
  for (const {slide,time} of slides) { mark(marks,slide,time); mark(marks,slide,time+.01) }
  assert.deepEqual(marks,slides)
  mark(marks,1,3)
  assert.deepEqual(marks,slides.slice(0,3))
})

test('cuts are merged, clamped and converted to continuous output offsets', () => {
  const cuts = [[6,8],[1,3],[2,4],[4,5],[-9,.2],[9,20]]
  assert.deepEqual(normalizeCuts(cuts,10),[[0,.2],[1,5],[6,8],[9,10]])
  assert.deepEqual(keptRanges(cuts,10),{length:2.8,ranges:[
    {start:.2,end:1,offset:0},{start:5,end:6,offset:.8},{start:8,end:9,offset:1.8}
  ]})
  assert.equal(cuts[0][0],6)
})

test('removing a complete slide has no residual marker at the join', () => {
  const {ranges} = keptRanges([[1,2]],5)
  assert.deepEqual(remapMarkers(slides,ranges),[{slide:1,time:0},{slide:3,time:2}])
})

test('a trim starts at the visible page, a mid-slide cut reassigns the boundary', () => {
  const {ranges} = keptRanges([[0,1.25],[1.75,2.5],[3.5,4]],4)
  assert.deepEqual(remapMarkers(slides,ranges),[{slide:2,time:0},{slide:1,time:.5},{slide:3,time:1}])
  assert.deepEqual(remapMarkers(slides,keptRanges([],4).ranges),slides)
})

test('long timecodes and sub-second precision', () => {
  assert.equal(timecode(3661.541,true),'01:01:01.5')
  assert.equal(timecode(59.99),'00:00:59')
  assert.equal(timecode(.3,true),'00:00.3')
})
