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
