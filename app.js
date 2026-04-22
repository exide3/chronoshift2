document.addEventListener('DOMContentLoaded', () => {
    // --- Состояние приложения ---
    const state = {
        layers: [], activeLayerId: null, tool: 'move',
        brushColor: '#0077b6', brushSize: 10, isDrawing: false,
        startX: 0, startY: 0, isDraggingLayer: false, isResizingLayer: false,
        isRotatingLayer: false, isPanning: false, editorInitialized: false
    };

    const viewState = { scale: 1, panX: 0, panY: 0 };
    const canvasContainer = document.getElementById('canvasContainer');
    const mainCanvas = document.getElementById('mainCanvas');
    const sidebar = document.getElementById('sidebar');
    const layersPanel = document.getElementById('layersPanel');
    const panelOverlay = document.getElementById('panelOverlay');

    function applyTransform() {
        mainCanvas.style.transform = `translate(${viewState.panX}px, ${viewState.panY}px) scale(${viewState.scale})`;
    }

    // --- Система истории (Undo/Redo) ИСПРАВЛЕНА ---
    const history = { past: [], future: [], maxSize: 20 };

    function cloneLayer(layer) {
        const clone = new Layer(layer.name);
        clone.id = layer.id;
        clone.visible = layer.visible;
        clone.filter = layer.filter;
        clone.x = layer.x; clone.y = layer.y;
        clone.width = layer.width; clone.height = layer.height;
        clone.rotation = layer.rotation;
        clone.flipH = layer.flipH; clone.flipV = layer.flipV;
        clone.canvas.width = layer.canvas.width;
        clone.canvas.height = layer.canvas.height;
        clone.ctx.drawImage(layer.canvas, 0, 0);
        return clone;
    }

    function saveHistory() {
        history.past.push({
            activeLayerId: state.activeLayerId,
            layers: state.layers.map(cloneLayer)
        });
        if (history.past.length > history.maxSize) history.past.shift();
        history.future = [];
    }

    function undo() {
        if (history.past.length === 0) return;
        history.future.push({
            activeLayerId: state.activeLayerId,
            layers: state.layers.map(cloneLayer)
        });
        const prev = history.past.pop();
        state.layers = prev.layers;
        state.activeLayerId = prev.activeLayerId;
        updateLayersUI();
        updateTransformInputs();
        renderMainCanvas();
    }

    function redo() {
        if (history.future.length === 0) return;
        history.past.push({
            activeLayerId: state.activeLayerId,
            layers: state.layers.map(cloneLayer)
        });
        const next = history.future.pop();
        state.layers = next.layers;
        state.activeLayerId = next.activeLayerId;
        updateLayersUI();
        updateTransformInputs();
        renderMainCanvas();
    }

    // Горячие клавиши с защитой от срабатывания в инпутах
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.ctrlKey && e.key === 'z') { e.preventDefault(); undo(); }
        if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) { e.preventDefault(); redo(); }
    });
    document.getElementById('undoBtn').onclick = undo;
    document.getElementById('redoBtn').onclick = redo;

    // --- Ядро ---
    const ctx = mainCanvas.getContext('2d');
    const layersListEl = document.getElementById('layersList');
    let canvasWidth = 800, canvasHeight = 600;

    class Layer {
        constructor(name, image=null){
            this.id = Date.now()+Math.random().toString(36).substr(2,9);
            this.name=name; this.visible=true; this.filter='none';
            this.x=0; this.y=0; this.rotation=0; this.flipH=1; this.flipV=1;
            this.canvas=document.createElement('canvas'); this.ctx=this.canvas.getContext('2d');
            if(image){
                this.width=image.width; this.height=image.height;
                this.canvas.width=image.width; this.canvas.height=image.height;
                this.ctx.drawImage(image,0,0);
            } else {
                this.width=canvasWidth; this.height=canvasHeight;
                this.canvas.width=canvasWidth; this.canvas.height=canvasHeight;
            }
        }
    }

    function getActiveLayer(){ return state.layers.find(l=>l.id===state.activeLayerId); }

    function renderMainCanvas(){
        ctx.clearRect(0,0,mainCanvas.width,mainCanvas.height);
        for(let i=state.layers.length-1; i>=0; i--){
            const l=state.layers[i]; if(!l.visible) continue;
            ctx.save();
            ctx.translate(l.x+l.width/2, l.y+l.height/2);
            ctx.rotate(l.rotation*Math.PI/180); ctx.scale(l.flipH,l.flipV);
            if(l.filter==='glitch'){
                ctx.drawImage(l.canvas,-l.width/2,-l.height/2,l.width,l.height);
                ctx.globalCompositeOperation='screen';
                ctx.drawImage(l.canvas,-l.width/2-3,-l.height/2,l.width,l.height);
                ctx.drawImage(l.canvas,-l.width/2+3,-l.height/2,l.width,l.height);
                ctx.globalCompositeOperation='source-over';
                const slices=8, h=l.height/slices;
                for(let s=0;s<slices;s++) if(s%2===0) ctx.drawImage(l.canvas,0,s*h,l.canvas.width,h,-l.width/2+6,-l.height/2+s*h,l.width,h);
            } else {
                ctx.filter=l.filter;
                ctx.drawImage(l.canvas,-l.width/2,-l.height/2,l.width,l.height);
            }
            ctx.restore();
        }
        const active=getActiveLayer();
        if(active && state.tool==='move'){
            ctx.save();
            ctx.translate(active.x+active.width/2, active.y+active.height/2);
            ctx.rotate(active.rotation*Math.PI/180);
            ctx.strokeStyle='#00b4d8'; ctx.lineWidth=2; ctx.setLineDash([5,5]);
            ctx.strokeRect(-active.width/2,-active.height/2,active.width,active.height);
            ctx.fillStyle='#0077b6'; ctx.fillRect(active.width/2-6,active.height/2-6,12,12);
            ctx.beginPath(); ctx.arc(-active.width/2,-active.height/2,8,0,Math.PI*2);
            ctx.fillStyle='#00b4d8'; ctx.fill(); ctx.strokeStyle='#fff'; ctx.lineWidth=2; ctx.setLineDash([]); ctx.stroke();
            ctx.restore();
        }
    }

    function updateLayersUI(){
        layersListEl.innerHTML='';
        state.layers.forEach((layer,idx)=>{
            const item=document.createElement('div');
            item.className=`layer-item ${layer.id===state.activeLayerId?'active':''}`;
            item.innerHTML=`<div class="layer-header">
                <i class="fas fa-eye${layer.visible?'':'-slash'} toggle-visibility"></i>
                <span class="layer-name">${layer.name}</span>
                <div class="layer-actions">
                    <i class="fas fa-pen rename-layer" title="Переименовать"></i>
                    <i class="fas fa-arrow-up move-up"></i>
                    <i class="fas fa-arrow-down move-down"></i>
                    <i class="fas fa-trash delete-layer"></i>
                </div></div>`;
            item.querySelector('.rename-layer').onclick=e=>{
                e.stopPropagation();
                const span=item.querySelector('.layer-name');
                const inp=document.createElement('input'); inp.type='text'; inp.value=layer.name; inp.className='layer-name-input';
                span.replaceWith(inp); inp.focus(); inp.select();
                const finish=()=>{layer.name=inp.value.trim()||layer.name; updateLayersUI();};
                inp.onblur=finish; inp.onkeydown=ev=>{if(ev.key==='Enter')inp.blur(); ev.stopPropagation();};
            };
            item.onclick=e=>{
                if(e.target.classList.contains('fa-eye')||e.target.classList.contains('fa-eye-slash')){saveHistory();layer.visible=!layer.visible;}
                else if(e.target.classList.contains('move-up')&&idx>0){saveHistory();[state.layers[idx-1],state.layers[idx]]=[state.layers[idx],state.layers[idx-1]];}
                else if(e.target.classList.contains('move-down')&&idx<state.layers.length-1){saveHistory();[state.layers[idx+1],state.layers[idx]]=[state.layers[idx],state.layers[idx+1]];}
                else if(e.target.classList.contains('delete-layer')){saveHistory();state.layers.splice(idx,1);if(state.activeLayerId===layer.id)state.activeLayerId=state.layers[0]?.id||null;}
                else{state.activeLayerId=layer.id; updateTransformInputs();}
                updateLayersUI(); renderMainCanvas();
            };
            layersListEl.appendChild(item);
        });
    }

    function updateTransformInputs(){
        const a=getActiveLayer(), w=document.getElementById('layerWidth'), h=document.getElementById('layerHeight');
        if(a){w.disabled=false;h.disabled=false;w.value=Math.round(a.width);h.value=Math.round(a.height);}
        else{w.disabled=true;h.disabled=true;w.value='';h.value='';}
    }

    function initEditor(w,h){
        mainCanvas.width=w; mainCanvas.height=h; canvasWidth=w; canvasHeight=h;
        document.getElementById('welcomeScreen').style.display='none';
        document.getElementById('settingsModal').style.display='none';
        document.getElementById('editorUI').style.display='flex';
        state.editorInitialized=true; viewState.scale=1; viewState.panX=0; viewState.panY=0;
        applyTransform(); renderMainCanvas();
    }

    document.getElementById('welcomeUploadBtn').onclick=()=>document.getElementById('imageUpload').click();
    document.getElementById('welcomeCreateBtn').onclick=()=>{
        document.getElementById('settingsModal').style.display='flex';
        document.getElementById('applySettings').textContent='Создать проект';
    };
    document.getElementById('imageUpload').onchange=function(e){
        const f=e.target.files[0]; if(!f)return;
        const r=new FileReader(); r.onload=ev=>{
            const img=new Image(); img.onload=()=>{
                if(!state.editorInitialized) initEditor(img.width,img.height);
                const nl=new Layer(`Изображение ${state.layers.length+1}`,img);
                nl.x=(canvasWidth-nl.width)/2; nl.y=(canvasHeight-nl.height)/2;
                state.layers.unshift(nl); state.activeLayerId=nl.id;
                updateLayersUI(); updateTransformInputs(); renderMainCanvas();
            }; img.src=ev.target.result;
        }; r.readAsDataURL(f); e.target.value='';
    };
    document.getElementById('editCanvasSizeBtn').onclick=()=>{
        document.getElementById('canvasW').value=mainCanvas.width;
        document.getElementById('canvasH').value=mainCanvas.height;
        document.getElementById('settingsModal').style.display='flex';
        document.getElementById('applySettings').textContent='Применить';
    };
    document.getElementById('closeSettings').onclick=()=>document.getElementById('settingsModal').style.display='none';
    document.getElementById('cancelSettings').onclick=()=>document.getElementById('settingsModal').style.display='none';
    document.querySelectorAll('.preset-item').forEach(b=>b.onclick=()=>{
        document.getElementById('canvasW').value=b.dataset.w; document.getElementById('canvasH').value=b.dataset.h;
    });
    document.getElementById('applySettings').onclick=()=>{
        const w=parseInt(document.getElementById('canvasW').value)||800, h=parseInt(document.getElementById('canvasH').value)||600;
        const bg=document.getElementById('canvasBgType').value; initEditor(w,h);
        if(state.layers.length===0){
            const l=new Layer("Фон",null); if(bg!=='transparent'){l.ctx.fillStyle=bg;l.ctx.fillRect(0,0,w,h);}
            state.layers.push(l); state.activeLayerId=l.id; updateLayersUI(); updateTransformInputs(); renderMainCanvas();
        }
    };

    document.getElementById('uploadBtn').onclick=()=>document.getElementById('imageUpload').click();
    document.getElementById('addLayerBtn').onclick=()=>{saveHistory();const nl=new Layer(`Слой ${state.layers.length+1}`);state.layers.unshift(nl);state.activeLayerId=nl.id;updateLayersUI();renderMainCanvas();};
    document.querySelectorAll('.top-toolbar .toolbar-left button[data-tool]').forEach(b=>b.onclick=()=>{
        document.querySelectorAll('.top-toolbar .toolbar-left button[data-tool]').forEach(x=>x.classList.remove('active'));
        b.classList.add('active'); state.tool=b.dataset.tool; canvasContainer.dataset.tool=state.tool; renderMainCanvas();
    });
    document.getElementById('brushColor').oninput=e=>state.brushColor=e.target.value;
    document.getElementById('brushSize').oninput=e=>state.brushSize=parseInt(e.target.value);
    document.getElementById('filtersList').onclick=e=>{
        const item=e.target.closest('.effect-item'); if(!item||item.id==='asciiEffectBtn')return;
        saveHistory(); document.querySelectorAll('.effect-item').forEach(i=>i.classList.remove('active'));
        item.classList.add('active'); const a=getActiveLayer(); if(a){a.filter=item.dataset.filter; renderMainCanvas();}
    };
    document.getElementById('layerWidth').onchange=function(){const a=getActiveLayer();if(a){saveHistory();a.width=parseInt(this.value);renderMainCanvas();}};
    document.getElementById('layerHeight').onchange=function(){const a=getActiveLayer();if(a){saveHistory();a.height=parseInt(this.value);renderMainCanvas();}};
    document.getElementById('rotateBtn').onclick=()=>{const a=getActiveLayer();if(a){saveHistory();a.rotation=(a.rotation+90)%360;renderMainCanvas();}};
    document.getElementById('flipHBtn').onclick=()=>{const a=getActiveLayer();if(a){saveHistory();a.flipH*=-1;renderMainCanvas();}};
    document.getElementById('flipVBtn').onclick=()=>{const a=getActiveLayer();if(a){saveHistory();a.flipV*=-1;renderMainCanvas();}};

    // Экспорт
    const exportBtn=document.getElementById('exportBtn'), exportDropdown=document.getElementById('exportDropdown');
    exportBtn.onclick=e=>{e.stopPropagation();exportDropdown.classList.toggle('show');};
    document.onclick=e=>{if(!exportDropdown.contains(e.target)&&e.target!==exportBtn)exportDropdown.classList.remove('show');};
    function exportImage(fmt){
        const pt=state.tool; state.tool='none'; renderMainCanvas();
        const tc=document.createElement('canvas'); tc.width=mainCanvas.width; tc.height=mainCanvas.height;
        const tctx=tc.getContext('2d'); if(fmt==='jpg'){tctx.fillStyle='#fff';tctx.fillRect(0,0,tc.width,tc.height);}
        tctx.drawImage(mainCanvas,0,0); const a=document.createElement('a'); a.download=`ChronoShift_Edit.${fmt}`;
        a.href=tc.toDataURL(`image/${fmt}`,fmt==='jpg'?0.92:undefined); a.click(); state.tool=pt; renderMainCanvas(); exportDropdown.classList.remove('show');
    }
    document.querySelectorAll('.export-option').forEach(o=>o.onclick=()=>exportImage(o.dataset.format));

    // ASCII
    function renderASCII(src, opt={}){
        const {charSet='@%#*+=-:. ',scale=0.2,colorMode=false,fontSize=8}=opt;
        const w=src.width,h=src.height,ctx=src.getContext('2d'),data=ctx.getImageData(0,0,w,h).data;
        const ac=document.createElement('canvas'),actx=ac.getContext('2d');
        const cw=fontSize*0.6,ch=fontSize,cols=Math.floor(w*scale),rows=Math.floor(h*scale*(cw/ch));
        ac.width=cols*cw; ac.height=rows*ch; actx.fillStyle='#000'; actx.fillRect(0,0,ac.width,ac.height);
        actx.font=`${fontSize}px monospace`; actx.textBaseline='top';
        const sx=w/cols,sy=h/rows;
        for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
            let r=0,g=0,b=0,cnt=0,px=Math.floor(x*sx),py=Math.floor(y*sy);
            for(let dy=0;dy<sy;dy++)for(let dx=0;dx<sx;dx++){const i=((py+dy)*w+(px+dx))*4;if(i<data.length){r+=data[i];g+=data[i+1];b+=data[i+2];cnt++;}}
            if(!cnt)continue; r/=cnt;g/=cnt;b/=cnt;
            const br=0.299*r+0.587*g+0.114*b;
            actx.fillStyle=colorMode?`rgb(${Math.floor(r)},${Math.floor(g)},${Math.floor(b)})`:'#0f0';
            actx.fillText(charSet[Math.floor((br/255)*(charSet.length-1))],x*cw,y*ch);
        }
        return ac;
    }
    const asciiModal=document.getElementById('asciiModal'), scaleRange=document.getElementById('asciiScale'), scaleVal=document.getElementById('scaleVal');
    scaleRange.oninput=()=>scaleVal.textContent=scaleRange.value;
    document.getElementById('asciiEffectBtn').onclick=()=>{if(!getActiveLayer())return; asciiModal.style.display='flex';};
    document.getElementById('closeAscii').onclick=()=>asciiModal.style.display='none';
    document.getElementById('cancelAscii').onclick=()=>asciiModal.style.display='none';
    document.getElementById('applyAscii').onclick=()=>{
        const a=getActiveLayer(); if(!a)return; saveHistory();
        const ac=renderASCII(a.canvas,{charSet:document.getElementById('asciiCharSet').value,scale:parseFloat(scaleRange.value),fontSize:parseInt(document.getElementById('asciiFontSize').value),colorMode:document.getElementById('asciiColor').checked});
        a.canvas.width=ac.width; a.canvas.height=ac.height; a.width=ac.width; a.height=ac.height;
        a.ctx.clearRect(0,0,a.canvas.width,a.canvas.height); a.ctx.drawImage(ac,0,0); a.filter='none';
        asciiModal.style.display='none'; updateTransformInputs(); renderMainCanvas();
    };

    // Математика
    function getMousePos(e){const r=mainCanvas.getBoundingClientRect();return{x:(e.clientX-r.left)/viewState.scale,y:(e.clientY-r.top)/viewState.scale};}
    function getLayerLocalCoords(p,l){
        let cx=p.x-(l.x+l.width/2),cy=p.y-(l.y+l.height/2),a=-l.rotation*Math.PI/180;
        const rx=cx*Math.cos(a)-cy*Math.sin(a),ry=cx*Math.sin(a)+cy*Math.cos(a);
        return{displayX:rx+l.width/2,displayY:ry+l.height/2,canvasX:(rx+l.width/2)*(l.canvas.width/l.width),canvasY:(ry+l.height/2)*(l.canvas.height/l.height)};
    }

    // 📱 Переключение панелей
    function togglePanel(panel){
        const isOpen=panel.classList.contains('open');
        sidebar.classList.remove('open'); layersPanel.classList.remove('open');
        if(!isOpen){panel.classList.add('open'); panelOverlay.classList.add('active');}
        else{panelOverlay.classList.remove('active');}
    }
    document.getElementById('toggleSidebarBtn').onclick=()=>togglePanel(sidebar);
    document.getElementById('toggleLayersBtn').onclick=()=>togglePanel(layersPanel);
    panelOverlay.onclick=()=>{sidebar.classList.remove('open');layersPanel.classList.remove('open');panelOverlay.classList.remove('active');};
    canvasContainer.onclick=()=>{if(window.innerWidth<=1100){sidebar.classList.remove('open');layersPanel.classList.remove('open');panelOverlay.classList.remove('active');}};

    // Мышь/Тач
    canvasContainer.onmousedown=e=>{if(state.tool==='navigate'){state.isPanning=true;state.startX=e.clientX;state.startY=e.clientY;}};
    mainCanvas.onmousedown=e=>{
        if(state.tool==='navigate')return;
        const a=getActiveLayer(); if(!a||!a.visible)return;
        const p=getMousePos(e),loc=getLayerLocalCoords(p,a);
        if(state.tool==='move'){
            if(Math.hypot(loc.displayX,loc.displayY)<14){saveHistory();state.isRotatingLayer=true;state.startX=p.x;state.startY=p.y;return;}
            if(loc.displayX>=a.width-15&&loc.displayX<=a.width+5&&loc.displayY>=a.height-15&&loc.displayY<=a.height+5){saveHistory();state.isResizingLayer=true;state.startX=p.x;state.startY=p.y;}
            else if(loc.displayX>=0&&loc.displayX<=a.width&&loc.displayY>=0&&loc.displayY<=a.height){saveHistory();state.isDraggingLayer=true;state.startX=p.x;state.startY=p.y;}
        } else if(state.tool==='draw'||state.tool==='eraser'){
            saveHistory(); state.isDrawing=true; a.ctx.lineCap='round';a.ctx.lineJoin='round';
            const sr=a.canvas.width/a.width; a.ctx.lineWidth=state.brushSize*sr;
            a.ctx.globalCompositeOperation=state.tool==='eraser'?'destination-out':'source-over';
            a.ctx.strokeStyle=state.tool==='eraser'?'rgba(0,0,0,1)':state.brushColor;
            a.ctx.beginPath(); a.ctx.moveTo(loc.canvasX,loc.canvasY);
        }
    };
    window.onmousemove=e=>{
        if(state.isPanning){viewState.panX+=e.clientX-state.startX;viewState.panY+=e.clientY-state.startY;state.startX=e.clientX;state.startY=e.clientY;applyTransform();return;}
        const a=getActiveLayer(); if(!a)return; const p=getMousePos(e);
        if(state.isRotatingLayer){const cx=a.x+a.width/2,cy=a.y+a.height/2;a.rotation=Math.atan2(p.y-cy,p.x-cx)*180/Math.PI+135;renderMainCanvas();return;}
        if(state.isDraggingLayer){a.x+=p.x-state.startX;a.y+=p.y-state.startY;state.startX=p.x;state.startY=p.y;renderMainCanvas();}
        else if(state.isResizingLayer){const dx=p.x-state.startX,dy=p.y-state.startY,ang=-a.rotation*Math.PI/180;
            a.width=Math.max(10,a.width+dx*Math.cos(ang)-dy*Math.sin(ang));a.height=Math.max(10,a.height+dx*Math.sin(ang)+dy*Math.cos(ang));
            state.startX=p.x;state.startY=p.y;updateTransformInputs();renderMainCanvas();}
        else if(state.isDrawing){const loc=getLayerLocalCoords(p,a);a.ctx.lineTo(loc.canvasX,loc.canvasY);a.ctx.stroke();renderMainCanvas();}
    };
    window.onmouseup=()=>{state.isDraggingLayer=false;state.isResizingLayer=false;state.isRotatingLayer=false;state.isPanning=false;if(state.isDrawing){state.isDrawing=false;const a=getActiveLayer();if(a)a.ctx.closePath();}};
    
    canvasContainer.onwheel=e=>{
        e.preventDefault(); const r=canvasContainer.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top;
        const d=e.deltaY>0?0.9:1.1, ns=Math.min(5,Math.max(0.1,viewState.scale*d));
        const cx=(mx-viewState.panX)/viewState.scale, cy=(my-viewState.panY)/viewState.scale;
        viewState.scale=ns; viewState.panX=mx-cx*ns; viewState.panY=my-cy*ns; applyTransform();
    },{passive:false};

    document.getElementById('welcomeScreen').style.display='flex';
});