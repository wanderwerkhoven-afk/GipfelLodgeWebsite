(function(){
  var body=document.body;
  function setSeason(s){
    if(s!=="winter"&&s!=="zomer")s="zomer";
    body.dataset.season=s;
    document.querySelectorAll("[data-season-btn]").forEach(function(b){
      var on=b.dataset.seasonBtn===s;
      b.classList.toggle("is-active",on);
      b.setAttribute("aria-pressed",on?"true":"false");
    });
  }
  document.querySelectorAll("[data-season-btn]").forEach(function(b){
    b.addEventListener("click",function(){setSeason(b.dataset.seasonBtn);});
  });
  var q=new URLSearchParams(location.search).get("seizoen");
  setSeason(q||"zomer");
  document.querySelectorAll(".act-filters").forEach(function(group){
    var grid=document.querySelector(".act-grid."+(group.classList.contains("season-winter")?"season-winter":"season-zomer"));
    group.querySelectorAll(".act-filter").forEach(function(btn){
      btn.addEventListener("click",function(){
        group.querySelectorAll(".act-filter").forEach(function(b){b.classList.remove("is-active");});
        btn.classList.add("is-active");
        var f=btn.dataset.filter;
        if(!grid)return;
        grid.querySelectorAll(".act-card").forEach(function(card){
          var show=f==="alle"||(" "+card.dataset.cats+" ").indexOf(" "+f+" ")>-1;
          card.classList.toggle("is-hidden",!show);
        });
      });
    });
  });
})();
