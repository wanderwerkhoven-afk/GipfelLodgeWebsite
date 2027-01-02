/* Gipfel Lodge: homepage-style zoom preview with gallery carousel navigation. */
(()=>{
'use strict';
const dialog=document.getElementById('lodgePhotoDialog');
const gallery=document.querySelector('.lodge-gallery-mosaic, .gallery--mosaic');
const overview=document.querySelector('.lodge-photo-overview');
if(!dialog||!gallery||typeof dialog.showModal!=='function')return;
const image=dialog.querySelector('.lodge-photo-dialog-image');
const caption=dialog.querySelector('.lodge-photo-dialog-caption');
const counter=dialog.querySelector('.lodge-photo-dialog-counter');
const prev=dialog.querySelector('.lodge-photo-dialog-prev');
const next=dialog.querySelector('.lodge-photo-dialog-next');
const closeButton=dialog.querySelector('.lodge-photo-dialog-close');
const sources=[...gallery.querySelectorAll('.lodge-photo-button, .gallery-trigger'),...(overview?overview.querySelectorAll('.lodge-photo-button'):[])];
/* Homepage: browse the full Der gallery set (45 photos, same order) from the
   embedded data block, starting at the clicked homepage photo. */
const galleryData=document.getElementById('lodgeGalleryData');
let photos=null;
if(galleryData){
  try{
    const items=JSON.parse(galleryData.textContent);
    if(Array.isArray(items)&&items.length){
      photos=items.filter(item=>item&&item.src).map(item=>({button:null,src:item.src,caption:item.caption||'Gipfel Lodge',alt:item.caption||'Gipfel Lodge'}));
    }
  }catch(e){photos=null}
}
if(!photos){
  photos=sources.map(button=>({button,src:button.dataset.photo||button.querySelector('img')?.currentSrc||button.querySelector('img')?.src,caption:button.dataset.caption||button.querySelector('span')?.textContent?.trim()||'Gipfel Lodge',alt:button.querySelector('img')?.alt||'Gipfel Lodge'})).filter(item=>item.src);
}
const normalizeSrc=src=>{try{return decodeURIComponent(String(src||'')).replace(/^(\.\.\/)+/,'').split('?')[0]}catch(e){return String(src||'')}};
if(!photos.length)return;
let current=0,opener=null,opening=false,closing=false,motion=null,touchStart=null,backgroundTap=null,suppressOverlayClick=false;
const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
let lockedScrollY=0;
let previousScrollBehavior='';
let scrollRestoreFrame=0;
function lockPageScroll(){
  if(document.body.classList.contains('lodge-gallery-scroll-locked'))return;
  if(scrollRestoreFrame){cancelAnimationFrame(scrollRestoreFrame);scrollRestoreFrame=0}
  lockedScrollY=window.scrollY;
  previousScrollBehavior=document.documentElement.style.scrollBehavior;
  document.documentElement.style.scrollBehavior='auto';
  document.body.style.top=`-${lockedScrollY}px`;
  document.body.classList.add('lodge-gallery-scroll-locked');
}
function unlockPageScroll(){
  if(!document.body.classList.contains('lodge-gallery-scroll-locked'))return;
  // Restore the original page position instantly, never using the site's
  // global smooth-scroll rule. iOS can otherwise animate from the collage top.
  document.body.classList.remove('lodge-gallery-scroll-locked');
  document.body.style.top='';
  window.scrollTo({left:0,top:lockedScrollY,behavior:'instant'});
  scrollRestoreFrame=requestAnimationFrame(()=>{
    scrollRestoreFrame=requestAnimationFrame(()=>{
      document.documentElement.style.scrollBehavior=previousScrollBehavior;
      scrollRestoreFrame=0;
    });
  });
}
const transform=(a,b)=>`translate(${a.left+a.width/2-b.left-b.width/2}px,${a.top+a.height/2-b.top-b.height/2}px) scale(${a.width/b.width},${a.height/b.height})`;
async function animate(frames,duration){
  if(reduced.matches||!image.animate)return;
  motion=image.animate(frames,{duration,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'});
  const active=motion;
  try{await active.finished}catch(e){}
  if(motion===active){active.cancel();motion=null}
}
function display(index){
  image.classList.remove('is-zoomed');
  current=(index+photos.length)%photos.length;
  const item=photos[current];
  image.src=item.src;image.alt=item.alt;caption.textContent=galleryData?'':item.caption;caption.hidden=!!galleryData;
  counter.textContent=`${current+1} / ${photos.length}`;
}
async function open(button){
  if(opening||closing||dialog.open)return;
  let index=photos.findIndex(item=>item.button===button);
  if(index<0){
    const clicked=normalizeSrc(button.dataset.photo||button.querySelector('img')?.getAttribute('src'));
    index=photos.findIndex(item=>normalizeSrc(item.src)===clicked);
  }
  if(index<0)index=0;
  opening=true;opener=button;display(index);
  dialog.classList.remove('is-closing','is-visible');
  dialog.classList.add('is-entering');
  try{await image.decode()}catch(e){}
  const from=button.querySelector('img')?.getBoundingClientRect();
  lockPageScroll();dialog.showModal();closeButton.focus({preventScroll:true});
  const to=image.getBoundingClientRect();
  dialog.classList.add('is-visible');
  if(from?.width&&from.height&&to.width&&to.height){
    await animate([{transform:transform(from,to),opacity:1},{transform:'none',opacity:1}],560);
  }
  dialog.classList.remove('is-entering');opening=false;
}
async function close(){
  if(!dialog.open||closing)return;
  closing=true;opening=false;
  dialog.classList.remove('is-visible','is-entering');dialog.classList.add('is-closing');
  if(motion){motion.cancel();motion=null}
  const from=opener?.querySelector('img')?.getBoundingClientRect();
  const to=image.getBoundingClientRect();
  if(from?.width&&from.height&&to.width&&to.height){
    await animate([{transform:'none',opacity:1},{transform:transform(from,to),opacity:1}],400);
  }
  // Native dialog focus restoration happens here; keep smooth scrolling off.
  dialog.close();closing=false;
}
function move(step){
  if(!dialog.open||opening||closing)return;
  if(motion){motion.cancel();motion=null}
  display(current+step);
  if(!reduced.matches)image.animate([{opacity:.65},{opacity:1}],{duration:180,easing:'ease-out'});
}
sources.forEach(button=>button.addEventListener('click',()=>{void open(button)}));
prev.addEventListener('click',()=>move(-1));
next.addEventListener('click',()=>move(1));
dialog.querySelector('.lodge-photo-dialog-mobile-prev')?.addEventListener('click',()=>move(-1));
dialog.querySelector('.lodge-photo-dialog-mobile-next')?.addEventListener('click',()=>move(1));
dialog.querySelector('.lodge-photo-dialog-save')?.addEventListener('click',()=>{
  // Use a direct image link: iOS Safari can offer Save to Photos from its image menu.
  const src=photos[current]?.src;
  if(!src)return;
  const a=document.createElement('a');
  a.href=src;
  a.download=src.split('/').pop()?.split('?')[0]||'gipfel-lodge-foto.jpg';
  document.body.appendChild(a);
  a.click();
  a.remove();
});
closeButton.addEventListener('click',()=>{void close()});
image.addEventListener('click',()=>{image.classList.toggle('is-zoomed')});
// A tap on any empty part of the overlay closes it, without intercepting
// the photo, caption, counter or navigation controls.
function isEmptyOverlayTarget(target){
  return target instanceof Element && !target.closest('button, .lodge-photo-dialog-image, .lodge-photo-dialog-caption, .lodge-photo-dialog-counter');
}
dialog.addEventListener('pointerdown',event=>{
  if(event.pointerType==='touch')return;
  backgroundTap={x:event.clientX,y:event.clientY,empty:isEmptyOverlayTarget(event.target)};
});
dialog.addEventListener('click',event=>{
  if(!isEmptyOverlayTarget(event.target))return;
  // Do not close after a drag or swipe.
  if(backgroundTap && (Math.abs(event.clientX-backgroundTap.x)>12 || Math.abs(event.clientY-backgroundTap.y)>12))return;
  if(touchStart||suppressOverlayClick){suppressOverlayClick=false;return}
  void close();
  backgroundTap=null;
});
dialog.addEventListener('cancel',event=>{event.preventDefault();void close()});
dialog.addEventListener('keydown',event=>{
  if(event.key==='ArrowLeft'){event.preventDefault();move(-1)}
  else if(event.key==='ArrowRight'){event.preventDefault();move(1)}
});
// Gallery gestures accept diagonal swipes as long as horizontal travel is intentional.
// Touch Events avoid iOS Safari's pointercancel during a diagonal finger movement.
const swipeThreshold=32;
function beginSwipe(x,y,id,target){
  if(target.closest('button'))return;
  touchStart={x,y,id,time:performance.now()};
}
function finishSwipe(x,y,id){
  if(!touchStart||touchStart.id!==id)return;
  const dx=x-touchStart.x,dy=y-touchStart.y;
  const elapsed=performance.now()-touchStart.time;
  touchStart=null;
  suppressOverlayClick=Math.hypot(dx,dy)>12;
  // Horizontal travel must be meaningful, but a natural diagonal is fine.
  if(Math.abs(dx)>=swipeThreshold && (Math.abs(dx)>=Math.abs(dy)*.45 || (elapsed<420 && Math.abs(dx)>=55))){
    move(dx<0?1:-1);
  }
}
if('ontouchstart' in window){
  dialog.addEventListener('touchstart',event=>{
    if(event.touches.length!==1){touchStart=null;return}
    const t=event.touches[0];
    beginSwipe(t.clientX,t.clientY,t.identifier,event.target);
  },{passive:true});
  dialog.addEventListener('touchend',event=>{
    const t=[...event.changedTouches].find(t=>t.identifier===touchStart?.id);
    if(t)finishSwipe(t.clientX,t.clientY,t.identifier);
  },{passive:true});
  dialog.addEventListener('touchcancel',()=>{touchStart=null},{passive:true});
}else{
  dialog.addEventListener('pointerdown',event=>{
    if(event.pointerType==='mouse')return;
    beginSwipe(event.clientX,event.clientY,event.pointerId,event.target);
  },{passive:true});
  dialog.addEventListener('pointerup',event=>finishSwipe(event.clientX,event.clientY,event.pointerId),{passive:true});
  dialog.addEventListener('pointercancel',()=>{touchStart=null},{passive:true});
}
dialog.addEventListener('close',()=>{
  dialog.classList.remove('is-visible','is-entering','is-closing');
  unlockPageScroll();
  image.removeAttribute('src');touchStart=null;backgroundTap=null;suppressOverlayClick=false;opening=false;closing=false;
  opener?.focus({preventScroll:true});
});
})();
