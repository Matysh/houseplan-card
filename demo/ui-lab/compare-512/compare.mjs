const get = id=>document.getElementById(id);
const view=document.querySelector('figure'), range=document.querySelector('input');
let scene='brick',scale='-zoom';
function refresh(){
  const weights={brick:'15,57 → 1,29 МиБ', '1':'16,18 → 0,94 МиБ', wallpaper:'12,54 → 0,73 МиБ'};
  get('weights').textContent=weights[scene];
  view.classList.toggle('zoom',!!scale);
  get('master').src=scene+'-1k'+scale+'.png';
  get('small').src=scene+'-512'+scale+'.png';
  const base='/?materials='+scene;
  get('fullLink').href=base+'&textures=1k';
  get('liteLink').href=base;
}
for(const button of document.querySelectorAll('button')){
  button.addEventListener('click',()=>{
    for(const entry of button.parentElement.children)entry.setAttribute('aria-pressed',String(entry===button));
    scene=button.dataset.scene??scene;
    scale=button.dataset.scale??scale;
    refresh();
  });
}
function slide(){
  view.style.setProperty('--pos',range.value+'%');
  get('left').hidden=range.valueAsNumber<14;
  get('right').hidden=range.valueAsNumber>86;
}
range.addEventListener('input',slide);
range.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight'].includes(event.key))return;
  event.preventDefault();
  range.valueAsNumber+=event.key==='ArrowRight'?5:-5;
  slide();
});
refresh();slide();
