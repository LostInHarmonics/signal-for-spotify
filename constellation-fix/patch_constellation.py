"""Speeds up the Constellation custom app. Re-run after updating it; the untouched copy is kept next to it as *.original."""
import os, shutil, sys
D = os.path.join(sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/.config/spicetify/CustomApps/constellation'), '')     # give a folder to try it on a copy
js, css = D + 'index.js', D + 'style.css'
if '__cstView' in open(js).read():  # already patched: start again from the untouched copies
    for f in (js, css): shutil.copy2(f + '.original', f)
s = open(js).read()
def r(a, b):
    global s
    if s.count(a) != 1: sys.exit(f'Constellation changed, patch not applied ({s.count(a)}x): {a[:70]}')
    s = s.replace(a, b)
# 1. only draw what is on screen
r('tickFrame:function(r){return!r.isShadow&&n(),i(),', 'tickFrame:function(r){!r.isShadow&&n();var __cstView=(function(c){var t=c.getTransform(),k=t.a||1,m=140*(window.devicePixelRatio||1)/k+30;return{l:-t.e/k-m,t:-t.f/k-m,r:(c.canvas.width-t.e)/k+m,b:(c.canvas.height-t.f)/k+m}})(r.ctx);'
  # 3. links have no mouse handlers, so the hidden hit-test copy does not need them
  'return!r.isShadow&&i(),')
r('m=r.graphData.nodes.filter(l);', 'm=r.graphData.nodes.filter(function(g){return g.x>=__cstView.l&&g.x<=__cstView.r&&g.y>=__cstView.t&&g.y<=__cstView.b&&l(g)});')
r('b=r.graphData.links.filter(l);b.forEach(E);', 'b=r.graphData.links.filter(function(q){var a=q.source,z=q.target,v=__cstView;return!(a.x<v.l&&z.x<v.l||a.x>v.r&&z.x>v.r||a.y<v.t&&z.y<v.t||a.y>v.b&&z.y>v.b)&&l(q)});b.forEach(E);')
r('b==="replace")){d.restore();return}', 'b==="replace"))return;')
# 3b. redraw the hit-test copy only when something moved, not on every hover highlight
r('d&&f()}if(d){qm(s,n.width,n.height);', 'if(d){var __t=st(n.canvas),__k=[__t.k,__t.x,__t.y,n.width,n.height,window.__cstRev||0].join();if(n.forceGraph.isEngineRunning()||n.isPointerDragging||__k!==n.__cstKey||n.__cstData!==n.graphData)n.__cstKey=__k,n.__cstData=n.graphData,f()}}if(d){qm(s,n.width,n.height);')
r('applyPhysics(r=!1){', 'applyPhysics(r=!1){window.__cstRev=(window.__cstRev||0)+1;')
r('setData(r,n,o){', 'setData(r,n,o){window.__cstRev=(window.__cstRev||0)+1;')
# 2a. plain dots skip the save/restore and styling path
r('b=e.y??0;r.save(),u==="dim"&&!d', 'b=e.y??0;if(m<6&&!d&&u!=="active"){r.globalAlpha=u==="dim"?o.dimAlpha:1,r.fillStyle=i,m<1?r.fillRect(g-p,b-p,p*2,p*2):(r.beginPath(),r.arc(g,b,p,0,Dt),r.fill()),r.globalAlpha=1;return}r.save(),u==="dim"&&!d')
# 2b. draw each label once, then reuse the picture
# 5. physics on a background thread, and no redraw while the next step is still being worked out
r('(r.forceLayout.tick(),r.onEngineTick())', '(window.__cstPhys?.tick(r)||r.forceLayout.tick(),r.onEngineTick())')
r('var d=!n.autoPauseRedraw||!!n.needsRedraw||n.forceGraph.isEngineRunning()||', 'var d=!n.autoPauseRedraw||!!n.needsRedraw||!!window.__cstLate||n.forceGraph.isEngineRunning()&&!window.__cstPhys?.waiting()||')
# 6. at most 5 ms of new labels per frame; the rest follow on the next frames
r('n.forceGraph.globalScale(w).tickFrame(),n.onRenderFramePost', 'window.__cstLate=!1,window.__cstBudget=performance.now()+5,n.forceGraph.globalScale(w).tickFrame(),window.__cstBudget=1/0,n.onRenderFramePost')
# 7. sleep when nothing moves, slide the picture while panning and zooming (loop.js)
r('this._animationCycle=function c(){var d=', 'this._animationCycle=function c(){window.__cstLoop.begin(n,c);var d=')
r('||n.graphData.links.some(function(k){return k.__photons&&k.__photons.length});', ';')     # moving particles are never used here
r('if(d){qm(s,n.width,n.height);var w=', 'if(d&&!window.__cstLoop.slide(n,s)){qm(s,n.width,n.height);var w=')
r('window.__cstBudget=1/0,', 'window.__cstBudget=1/0,window.__cstLoop.drawn(n),')
r('n.tweenGroup.update(),n.animationFrameRequestId=requestAnimationFrame(c)})()', 'n.tweenGroup.update(),window.__cstLoop.next(n,c,d)})()')
r('pauseAnimation:function(r){return ', 'pauseAnimation:function(r){return window.__cstLoop.rest(r),')
# 8. no passes over every link for arrows and particles that are never shown, and quicker sorting of links into colors
r('!r.isShadow&&s(),!r.isShadow&&a(),', 'r.linkDirectionalArrowLength&&!r.isShadow&&s(),r.linkDirectionalParticles&&!r.isShadow&&a(),')
r('var S=Rm(w,[u,f,c]);', 'var S=window.__cstLoop.group(w,u,f,c);')
# 10. covers are fetched when they are first drawn, not all at once on opening (covers.js)
r('c=(g,b)=>{i.get(g)!==b&&(i.set(g,b),tp(b,f))};for(let[g,b]of r)c(g,b);let d=[];for(let g of e.nodes())g.type!==ee.TRACK&&!i.has(g.uri)&&!s.has(g.uri)&&(s.add(g.uri),d.push(g.uri));let p=!1,m=!1;return d.length&&Fn(d).then(g=>{if(m=!0,!p){for(let[b,x]of g)x.imageUrl&&!i.has(b)&&c(b,x.imageUrl);f()}}),()=>{if(p=!0,!m)for(let g of d)s.delete(g)}}',
  'c=(g,b)=>{i.get(g)!==b&&i.set(g,b)};for(let[g,b]of r)c(g,b);return window.__cstCovers.serve(i,{known:s,find:Fn,set:c,drawn:f})}')
r('setTimeout(()=>{a.current=!1,o?.resume()},R0)', 'setTimeout(()=>{a.current=!1,o?.resume(),o?.destroyed||o?.redraw()},R0)')     # show them as they arrive
# 11. ordinary items are drawn without saving and restoring the pen for each: at 3,000 items a frame that left hundreds of MB of throwaway state
r('r.globalAlpha=1;return}r.save(),u==="dim"&&!d', 'r.globalAlpha=1;return}if(!d&&!c&&u!=="active"&&!o.expanding){let w=2*m*(window.devicePixelRatio||1),q=window.__cstCovers.get(a,e,w);r.globalAlpha=u==="dim"?o.dimAlpha:1;if(e.type!=="track"||q!==void 0)window.__cstCovers.paint(G0,e,r,p,i,s.text,q,w),r.lineWidth=2/n,r.strokeStyle=i,r.beginPath(),r.arc(g,b,p,0,Dt),r.stroke();else r.fillStyle=i,r.beginPath(),r.arc(g,b,p,0,Dt),r.fill();m>=13&&L0(e,r,n,p,s);r.globalAlpha=1;return}r.save(),u==="dim"&&!d')
r('y=x?I0(a.get(e.uri)):void 0', '__w=2*m*(window.devicePixelRatio||1),y=x?window.__cstCovers.get(a,e,__w):void 0')
r('(G0(e,r,p,i,s.text,y),r.lineWidth=2/n,', '(window.__cstCovers.paint(G0,e,r,p,i,s.text,y,__w),r.lineWidth=2/n,')     # small round pictures from shared sheets
# 9. whether an item can be expanded only matters for the one being pointed at
r('s.expandable=ur(l)&&!c.expanded.has(l.uri),s.expanding=c.expandingUri===l.uri,', 's.expanding=c.expandingUri===l.uri,s.expandable=(s.emphasis==="active"||s.expanding)&&ur(l)&&!c.expanded.has(l.uri),')
s = s.replace('"use strict";', '"use strict";' + ''.join(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), f)).read() for f in ('physics.js', 'loop.js', 'covers.js')), 1)
a = s.index('L0=(e,r,n,o,i)=>{'); b = s.index(',rp=(e,r,n)=>', a)
s = s[:a] + '''L0=(e,r,n,o,i)=>{let d=window.devicePixelRatio||1,q=window.__cstLabels??=new Map,k=e.shortLabel+"|"+i.text+"|"+i.surface+"|"+d,c=q.get(k);if(!c){if(performance.now()>(window.__cstBudget??1/0)){window.__cstLate=!0;return}q.size>1500&&q.clear(),c=document.createElement("canvas");let t=c.getContext("2d"),F=`600 ${T0*d}px sans-serif`;t.font=F,c.width=Math.ceil(t.measureText(e.shortLabel).width+8*d),c.height=Math.ceil(T0*d*1.5+4*d),t.font=F,t.textAlign="center",t.textBaseline="top",t.lineWidth=3*d,t.strokeStyle=i.surface,t.strokeText(e.shortLabel,c.width/2,2*d),t.fillStyle=i.text,t.fillText(e.shortLabel,c.width/2,2*d),q.set(k,c)}let w=c.width/d/n,h=c.height/d/n;r.drawImage(c,(e.x??0)-w/2,(e.y??0)+o+1/n,w,h)}''' + s[b:]
for f in (js, css):
    shutil.copy2(f, f + '.original')
open(js, 'w').write(s)
# 4. no live blur over a moving canvas; make the panels nearly solid instead
open(css, 'a').write('\n.backdrop-blur,.backdrop-blur-sm,.backdrop-blur-md,.backdrop-blur-xl{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}.bg-spice-card\\/80{background-color:color-mix(in srgb,var(--spice-card) 96%,transparent)!important}\n')
print('patched')
