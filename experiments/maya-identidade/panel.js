export function panel({name,study,brows}){
 document.body.insertAdjacentHTML("afterbegin",`<style>
*{box-sizing:border-box}body{margin:0;background:#22222c;color:#fff4e6;font:14px system-ui;overflow:hidden}canvas{display:block;touch-action:none}
header,nav,aside,footer{position:fixed;z-index:1}header{left:24px;top:22px;pointer-events:none}h1{font:normal 32px Georgia;margin:0 0 7px}
small{color:#d5b397;text-transform:uppercase;font-size:10px;letter-spacing:2px}
nav,footer{display:flex;gap:5px;flex-wrap:wrap;align-items:center;justify-content:center;left:50%;transform:translateX(-50%);width:max-content;max-width:97vw}nav{top:20px}nav button{padding:8px 10px} @media(max-width:1100px){header{display:none}}footer{bottom:12px;background:#22222cda;padding:6px 11px;border-radius:22px}
button,aside{background:#343540;color:inherit;border:1px solid #ffffff18;border-radius:16px}
button{padding:9px 14px;font:inherit;cursor:pointer}button:hover,button.on{background:#f2be96;color:#251e24}
aside{right:20px;top:90px;width:188px;padding:15px}label{display:block;margin:10px 0}input{accent-color:#efb18d;vertical-align:middle;max-width:100%}
aside input{width:100%}#amount{width:200px}#read{font-variant-numeric:tabular-nums;min-width:118px}
p{font-size:12px;line-height:1.5;color:#dbcbbb;margin-bottom:0}
@media(max-width:900px){header{display:none}button{font-size:12px;padding:7px 9px}aside{width:145px;top:65px;right:6px;padding:8px}aside p{display:none}nav{top:8px}footer{bottom:6px}#amount{width:105px}}
</style>
<header><small>${study}</small><h1>${name}</h1></header>
<nav><button id="whole" class="on">Corpo</button><button id="face">Rosto</button><button id="hands">Mãos</button><button id="feet">Pés</button><button data-a="0">Frente</button><button data-a="40">¾</button><button data-a="90">Perfil</button><button data-a="180">Costas</button><button id="spin">Girar</button></nav>
<style>
aside{top:78px;scrollbar-width:thin;max-height:calc(100dvh - 155px);overflow:auto}aside button{padding:6px 9px}aside label{margin:4px 0} aside button{font-size:12px;margin-bottom:3px}
input[type=range]{display:block;cursor:pointer}
button:disabled{opacity:.5}#info{font-size:12px;color:#edc2a2}
@media(max-width:750px){aside{top:auto;bottom:58px;left:2%;width:96%;display:grid;grid-template-columns:repeat(3,1fr);gap:4px;padding:6px}aside label{margin:1px;font-size:11px}aside small,#info{display:none}aside input[type=range]{width:90%}footer{padding:4px}nav{gap:2px}}
</style>
<aside><small>Expressão</small>
<label>Olhar<input id="gaze" type=range min=-100 max=100 value=0></label><label>Piscar<input id="blink" type=range min=0 max=100 value=0></label>
<label>Abrir a boca<input id="open" type=range min=0 max=100 value=0></label>
<label>Sorrir<input id="smile" type=range min=0 max=100 value=0></label>
${brows?'<label>Sobrancelha<input id="brow" type=range min=-100 max=100 value=0></label>':''}
<button id="talk">Animar fala</button><button id="neutral">Neutro</button>
<label>Virar a cabeça<input id="head" type=range min=-35 max=35 value=0></label>
<label>Erguer braços<input id="raise" type=range min=0 max=66 value=0></label>
<label>Dobrar cotovelos<input id="bend" type=range min=0 max=105 value=0></label>
<button id="hide">Ocultar braços</button><button id="reset">Início</button>
<button id="edges" class="on">Contorno</button><button id="clay">Relevo</button><button id="wire">Malha facial</button><button id="bones">Ossos</button>
<button id="brush">Pintar</button>
<div id="tools" hidden><input id="ink" aria-label="Cor" type="color" value="#b14456">
<label>Raio<input id="radius" type=range min=3 max=45 value=14></label>
<button id="undo">Desfazer</button></div>
<p id="info">Arraste para girar a câmera. Use os controles para ajustar a pose.</p></aside>
<style>
#timeline{display:flex;gap:10px;align-items:center;font-size:12px;background:#31303d;padding:5px 12px;border-radius:16px}
#timeline input{width:130px} #timeline[hidden]{display:none}
footer{max-width:96vw}footer button{padding:7px 11px}
@media(max-width:750px){footer{bottom:2px}footer button{padding:5px;font-size:11px}aside{bottom:95px}#timeline input{width:88px}}
</style>
<footer><button id="walk">Andar</button><button id="sit">Sentar</button><span id="timeline" hidden><input aria-label="Tempo da ação" type="range" id="time" min="0" max="1000" value="0"><output id="clock"></output></span><button id="play">Animar</button><button id="rest">Repouso</button><button id="mark">Testar marca</button><button id="save">Salvar pose PLY</button></footer>
<style>
@media(max-width:750px){aside{grid-template-columns:repeat(4,minmax(0,1fr));bottom:88px}aside label{font-size:10px}aside button{font-size:10px;padding:4px 2px;margin:0}#tools{grid-column:span 3}#tools:not([hidden]){display:flex;align-items:center}footer{gap:2px}#timeline{padding:2px 6px}}
</style>
`)
}
