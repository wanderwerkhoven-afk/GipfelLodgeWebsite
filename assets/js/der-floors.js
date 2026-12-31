document.querySelectorAll(".der-floor-card").forEach(function(card,i){
 var track=card.querySelector(".der-floor-track"),n=track.children.length,idx=0;
 var dots=card.querySelector(".der-floor-dots");
 for(var d=0;d<n;d++){var el=document.createElement("i");if(!d)el.className="on";dots.appendChild(el);}
 function go(k){idx=(k+n)%n;track.style.transform="translateX(-"+idx*100+"%)";
  dots.querySelectorAll("i").forEach(function(el,j){el.classList.toggle("on",j===idx);});}
 card.querySelector(".prev").addEventListener("click",function(){go(idx-1);});
 card.querySelector(".next").addEventListener("click",function(){go(idx+1);});
 var x=null;card.querySelector(".der-floor-media").addEventListener("touchstart",function(e){x=e.touches[0].clientX;},{passive:true});
 card.querySelector(".der-floor-media").addEventListener("touchend",function(e){if(x===null)return;var dx=e.changedTouches[0].clientX-x;if(Math.abs(dx)>40)go(idx+(dx<0?1:-1));x=null;},{passive:true});
 card.style.transitionDelay=(i*0.12)+"s";
});
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("in");io.unobserve(e.target);}});},{threshold:.15});
document.querySelectorAll(".der-floor-card").forEach(function(c){io.observe(c);});
var gio=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("in");gio.unobserve(e.target);}});},{threshold:.12});
document.querySelectorAll(".der-gallery-photo").forEach(function(c){gio.observe(c);});
/* Fullscreen preview: zoom in bij openen, zoom uit bij sluiten */
(function(){
 var photos=[].slice.call(document.querySelectorAll(".der-gallery-photo img"));
 if(!photos.length)return;
 var lb=document.createElement("div");lb.className="der-lightbox";lb.setAttribute("role","dialog");lb.setAttribute("aria-label",(window.GipfelI18n?window.GipfelI18n.t("lightboxLabel"):"Foto fullscreen"));
 lb.innerHTML='<figure><img alt=""></figure><button class="der-lb-close" aria-label=\""+(window.GipfelI18n?window.GipfelI18n.t("close"):"Sluiten")+"\">&times;</button><button class="der-lb-prev" aria-label=\""+(window.GipfelI18n?window.GipfelI18n.t("prevPhoto"):"Vorige foto")+"\">&#8249;</button><button class="der-lb-next" aria-label=\""+(window.GipfelI18n?window.GipfelI18n.t("nextPhoto"):"Volgende foto")+"\">&#8250;</button><div class="der-lb-count"></div>';
 document.body.appendChild(lb);
 var img=lb.querySelector("img"),count=lb.querySelector(".der-lb-count"),idx=0,open=false;
 function show(i){idx=(i+photos.length)%photos.length;img.classList.remove("zoomed");img.src=photos[idx].currentSrc||photos[idx].src;img.alt=photos[idx].alt;count.textContent=(idx+1)+" / "+photos.length;}
 function openLb(i){show(i);open=true;lb.classList.add("open");document.body.style.overflow="hidden";requestAnimationFrame(function(){requestAnimationFrame(function(){lb.classList.add("show");});});}
 function closeLb(){if(!open)return;open=false;lb.classList.add("closing");lb.classList.remove("show");setTimeout(function(){lb.classList.remove("open","closing");document.body.style.overflow="";},320);}
 photos.forEach(function(p,i){p.parentElement.addEventListener("click",function(){openLb(i);});});
 lb.querySelector(".der-lb-close").addEventListener("click",closeLb);
 lb.querySelector(".der-lb-prev").addEventListener("click",function(e){e.stopPropagation();show(idx-1);});
 lb.querySelector(".der-lb-next").addEventListener("click",function(e){e.stopPropagation();show(idx+1);});
 lb.addEventListener("click",function(e){if(e.target===lb||e.target.tagName==="FIGURE")closeLb();});
 img.addEventListener("click",function(e){e.stopPropagation();img.classList.toggle("zoomed");});
 document.addEventListener("keydown",function(e){if(!open)return;if(e.key==="Escape")closeLb();if(e.key==="ArrowRight")show(idx+1);if(e.key==="ArrowLeft")show(idx-1);});
 var tx=null;lb.addEventListener("touchstart",function(e){tx=e.touches[0].clientX;},{passive:true});
 lb.addEventListener("touchend",function(e){if(tx===null)return;var dx=e.changedTouches[0].clientX-tx;if(Math.abs(dx)>45)show(idx+(dx<0?1:-1));tx=null;},{passive:true});
 var m=location.hash.match(/^#foto-(\d+)$/);if(m)openLb(Math.min(photos.length,Math.max(1,+m[1]))-1);
})();
