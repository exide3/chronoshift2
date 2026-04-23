document.addEventListener('DOMContentLoaded', () => {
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

    // --- История (Undo/Redo) ---
    const history = { past: [], future: [], maxSize: 25 };
    function cloneLayer(layer) {
        const c = new Layer(layer.name);
        c.id=layer.id; c.visible=layer.visible; c.x=layer.x; c.y=layer.y;
        c.width=layer.width; c.height=layer.height; c.rotation=layer.rotation;
        c.flipH=layer.flipH; c.flipV=layer.flipV; c.opacity=layer.opacity;
        c.blendMode=layer.blendMode; c.effects=JSON.parse(JSON.stringify(layer.effects));
        c.canvas.width=layer.canvas.width; c.canvas.height=layer.canvas.height;
        c.ctx.drawImage(layer.canvas,0,0);
        return c;
    }
    function saveHistory() {
        history.past.push({ activeLayerId: state.activeLayerId, layers: state.layers.map(cloneLayer) });
        if(history.past.length>history.maxSize) history.past.shift();
        history.future=[];
    }
    function undo() {
        if(!history.past.length) return;
        history.future.push({ activeLayerId: state.activeLayerId, layers: state.layers.map(cloneLayer) });
        const p=history.past.pop(); state.layers=p.layers; state.activeLayerId=p.activeLayerId;
        updateLayersUI(); updateTransformInputs(); renderMainCanvas();
    }
    function redo() {
        if(!history.future.length) return;
        history.past.push({ activeLayerId: state.activeLayerId, layers: state.layers.map(cloneLayer) });
        const n=history.future.pop(); state.layers=n.layers; state.activeLayerId=n.activeLayerId;
        updateLayersUI(); updateTransformInputs(); renderMainCanvas();
    }

    // 🔥 ИСПРАВЛЕНИЕ: Надежный Ctrl+Z / Cmd+Z
    document.addEventListener('keydown', (e) => {
        const tag = e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;
        const isCtrl = e.ctrlKey || e.metaKey;
        if (isCtrl && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
        if (isCtrl && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); redo(); }
    });
    document.getElementById('undoBtn').onclick = undo;
    document.getElementById('redoBtn').onclick = redo;

    const ctx = mainCanvas.getContext('2d');
    const layersListEl = document.getElementById('layersList');
    let canvasWidth=800, canvasHeight=600;

    class Layer {
        constructor(name, image=null){
            this.id=Date.now()+Math.random().toString(36).substr(2,9);
            this.name=name; this.visible=true; this.x=0; this.y=0;
            this.rotation=0; this.flipH=1; this.flipV=1;
            this.opacity=1; this.blendMode='source-over'; this.effects=[];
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
        for(let i=state.layers.length-1;i>=0;i--){
            const l=state.layers[i]; if(!l.visible) continue;
            ctx.save();
            ctx.globalAlpha = l.opacity;
            ctx.globalCompositeOperation = l.blendMode;
            ctx.translate(l.x+l.width/2, l.y+l.height/2);
            ctx.rotate(l.rotation*Math.PI/180); ctx.scale(l.flipH,l.flipV);
            
            const filterStr = l.effects.filter(e=>e.type!=='ascii' && e.type!=='glitch').map(e=>e.filter).join(' ');
            ctx.filter = filterStr || 'none';

            if(l.effects.some(e=>e.type==='glitch')){
                ctx.drawImage(l.canvas,-l.width/2,-l.height/2,l.width,l.height);
                ctx.globalCompositeOperation='screen';
                ctx.drawImage(l.canvas,-l.width/2-3,-l.height/2,l.width,l.height);
                ctx.drawImage(l.canvas,-l.width/2+3,-l.height/2,l.width,l.height);
                ctx.globalCompositeOperation=l.blendMode;
                const slices=8,h=l.height/slices;
                for(let s=0;s<slices;s++) if(s%2===0) ctx.drawImage(l.canvas,0,s*h,l.canvas.width,h,-l.width/2+6,-l.height/2+s*h,l.width,h);
            } else {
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

    // --- UI Слоёв ---
    function updateLayersUI(){
        layersListEl.innerHTML='';
        state.layers.forEach((layer,idx)=>{
            const item=document.createElement('div');
            item.className=`layer-item ${layer.id===state.activeLayerId?'active':''}`;
            item.innerHTML=`
                <div class="layer-header">
                    <i class="fas fa-eye${layer.visible?'':'-slash'} toggle-visibility"></i>
                    <span class="layer-name">${layer.name}</span>
                    <div class="layer-actions">
                        <i class="fas fa-pen rename-layer" title="Переименовать"></i>
                        <i class="fas fa-arrow-up move-up"></i>
                        <i class="fas fa-arrow-down move-down"></i>
                        <i class="fas fa-trash delete-layer"></i>
                    </div>
                </div>
                <div class="layer-controls">
                    <input type="range" min="0" max="1" step="0.05" value="${layer.opacity}" class="layer-opacity">
                    <div class="blend-wrapper">
                        <button class="blend-btn">${layer.blendMode==='source-over'?'Normal':layer.blendMode} <i class="fas fa-caret-down"></i></button>
                        <div class="blend-dropdown">
                            <div class="blend-opt" data-mode="source-over">Normal</div>
                            <div class="blend-opt" data-mode="multiply">Multiply</div>
                            <div class="blend-opt" data-mode="screen">Screen</div>
                            <div class="blend-opt" data-mode="overlay">Overlay</div>
                            <div class="blend-opt" data-mode="darken">Darken</div>
                            <div class="blend-opt" data-mode="lighten">Lighten</div>
                            <div class="blend-opt" data-mode="difference">Difference</div>
                        </div>
                    </div>
                </div>
                <div class="active-effects">
                    ${layer.effects.map((e,i)=>`<div class="active-effect-tag">${e.name} <i class="fas fa-times remove-effect" data-idx="${i}"></i></div>`).join('')}
                </div>
            `;

            // 🔥 ИСПРАВЛЕНИЕ: Глазик теперь работает
            item.querySelector('.toggle-visibility').onclick = (e) => {
                e.stopPropagation();
                saveHistory();
                layer.visible = !layer.visible;
                updateLayersUI();
                renderMainCanvas();
            };

            item.querySelector('.layer-opacity').oninput=e=>{layer.opacity=parseFloat(e.target.value); renderMainCanvas();};
            item.querySelector('.blend-btn').onclick=e=>{
                e.stopPropagation();
                const dd=item.querySelector('.blend-dropdown');
                document.querySelectorAll('.blend-dropdown').forEach(d=>d.classList.remove('show'));
                dd.classList.toggle('show');
            };
            item.querySelectorAll('.blend-opt').forEach(opt=>opt.onclick=()=>{
                saveHistory(); layer.blendMode=opt.dataset.mode;
                item.querySelector('.blend-btn').childNodes[0].textContent = opt.textContent+' ';
                item.querySelector('.blend-dropdown').classList.remove('show');
                renderMainCanvas();
            });
            item.querySelectorAll('.remove-effect').forEach(btn=>btn.onclick=e=>{
                e.stopPropagation(); saveHistory();
                layer.effects.splice(parseInt(btn.dataset.idx),1);
                updateLayersUI(); renderMainCanvas();
            });
            item.querySelector('.rename-layer').onclick=e=>{
                e.stopPropagation();
                const span=item.querySelector('.layer-name');
                const inp=document.createElement('input'); inp.type='text'; inp.value=layer.name; inp.className='layer-name-input';
                span.replaceWith(inp); inp.focus(); inp.select();
                const finish=()=>{layer.name=inp.value.trim()||layer.name; updateLayersUI();};
                inp.onblur=finish; inp.onkeydown=ev=>{if(ev.key==='Enter')inp.blur(); ev.stopPropagation();};
            };
            item.onclick=e=>{
                if(e.target.closest('.layer-controls')||e.target.closest('.active-effects')||e.target.closest('.layer-actions')||e.target.closest('.toggle-visibility')) return;
                state.activeLayerId=layer.id; updateTransformInputs(); updateLayersUI(); renderMainCanvas();
            };
            layersListEl.appendChild(item);
        });
    }

    function updateTransformInputs(){
        const a=getActiveLayer(), w=document.getElementById('layerWidth'), h=document.getElementById('layerHeight');
        if(a){w.disabled=false;h.disabled=false;w.value=Math.round(a.width);h.value=Math.round(a.height);}
        else{w.disabled=true;h.disabled=true;w.value='';h.value='';}
    }

    // --- Эффекты: Каталог ---
    const EFFECT_CATALOG = {
        blur: {name:'Размытие', vars:[{l:'Легкое',f:'blur(2px)'},{l:'Среднее',f:'blur(5px)'},{l:'Сильное',f:'blur(10px)'}], settings:[{k:'px',l:'Радиус (px)',min:0,max:20,step:1,d:4}]},
        brightness: {name:'Яркость', vars:[{l:'Темнее',f:'brightness(80%)'},{l:'Светлее',f:'brightness(120%)'},{l:'Ярко',f:'brightness(150%)'}], settings:[{k:'%',l:'Значение (%)',min:0,max:200,step:5,d:100}]},
        contrast: {name:'Контраст', vars:[{l:'Мягкий',f:'contrast(80%)'},{l:'Жесткий',f:'contrast(130%)'},{l:'Экстрим',f:'contrast(200%)'}], settings:[{k:'%',l:'Значение (%)',min:0,max:200,step:5,d:100}]},
        saturate: {name:'Насыщенность', vars:[{l:'Тускло',f:'saturate(50%)'},{l:'Сочно',f:'saturate(150%)'},{l:'Кислота',f:'saturate(300%)'}], settings:[{k:'%',l:'Значение (%)',min:0,max:300,step:5,d:100}]},
        hue: {name:'Оттенок', vars:[{l:'Теплый',f:'hue-rotate(30deg)'},{l:'Холодный',f:'hue-rotate(180deg)'},{l:'Неон',f:'hue-rotate(270deg)'}], settings:[{k:'deg',l:'Поворот (deg)',min:0,max:360,step:1,d:0}]},
        invert: {name:'Негатив', vars:[{l:'Полный',f:'invert(100%)'},{l:'Частичный',f:'invert(50%)'}], settings:[{k:'%',l:'Инверсия (%)',min:0,max:100,step:5,d:100}]},
        sepia: {name:'Сепия', vars:[{l:'Легкая',f:'sepia(50%)'},{l:'Классика',f:'sepia(100%)'}], settings:[{k:'%',l:'Интенсивность (%)',min:0,max:100,step:5,d:100}]},
        grayscale: {name:'Ч/Б', vars:[{l:'Полный',f:'grayscale(100%)'},{l:'Частичный',f:'grayscale(50%)'}], settings:[{k:'%',l:'Интенсивность (%)',min:0,max:100,step:5,d:100}]},
        glitch: {name:'Глитч', vars:[{l:'Легкий',f:'glitch(1)'},{l:'Жесткий',f:'glitch(2)'}], settings:[]},
        ascii: {name:'ASCII Art', vars:[], settings:[], isSpecial:true} // 🔥 Возвращен ASCII
    };

    const filtersList = document.getElementById('filtersList');
    Object.entries(EFFECT_CATALOG).forEach(([key, cfg])=>{
        const el=document.createElement('div'); el.className='effect-item'; el.dataset.type=key;
        el.innerHTML=`
            <span class="effect-label">${cfg.name}</span>
            <div class="effect-actions">
                <button class="effect-btn add-effect" title="Добавить"><i class="fas fa-plus"></i></button>
                ${cfg.vars.length?`<button class="effect-btn toggle-vars" title="Вариации"><i class="fas fa-caret-down"></i></button>`:''}
                ${cfg.settings.length?`<button class="effect-btn open-settings" title="Настройки"><i class="fas fa-cog"></i></button>`:''}
            </div>
            ${cfg.vars.length?`<div class="effect-dropdown">${cfg.vars.map(v=>`<div class="effect-var" data-filter="${v.f}">${v.l}</div>`).join('')}</div>`:''}
        `;
        
        // Обработка кнопки "+"
        el.querySelector('.add-effect').onclick=e=>{
            e.stopPropagation(); const a=getActiveLayer(); if(!a) return;
            if(cfg.isSpecial && key==='ascii'){
                openAsciiModal(); return;
            }
            saveHistory();
            const def = cfg.settings.length ? `${key}(${cfg.settings[0].d}${cfg.settings[0].k})` : (key==='glitch'?'glitch':'none');
            a.effects.push({type:key, name:cfg.name, filter:def, params:{}});
            updateLayersUI(); renderMainCanvas();
        };

        if(cfg.vars.length){
            el.querySelector('.toggle-vars').onclick=e=>{
                e.stopPropagation();
                const dd=el.querySelector('.effect-dropdown');
                document.querySelectorAll('.effect-dropdown').forEach(d=>d.classList.remove('show'));
                dd.classList.toggle('show');
            };
            el.querySelectorAll('.effect-var').forEach(v=>v.onclick=()=>{
                const a=getActiveLayer(); if(!a) return; saveHistory();
                a.effects.push({type:key, name:cfg.name, filter:v.dataset.filter, params:{}});
                el.querySelector('.effect-dropdown').classList.remove('show');
                updateLayersUI(); renderMainCanvas();
            });
        }

        if(cfg.settings.length){
            el.querySelector('.open-settings').onclick=e=>{
                e.stopPropagation(); openEffectSettings(key, cfg);
            };
        }
        filtersList.appendChild(el);
    });

    // --- Модалки настроек ---
    let currentEffectConfig = null;
    function openEffectSettings(type, cfg){
        currentEffectConfig = {type, cfg};
        document.getElementById('effectSettingsTitle').textContent = `Настройки: ${cfg.name}`;
        const body = document.getElementById('effectSettingsBody');
        body.innerHTML = cfg.settings.map(s=>`
            <div class="input-field">
                <label>${s.l}: <span id="val_${s.k}">${s.d}</span></label>
                <input type="range" id="set_${s.k}" min="${s.min}" max="${s.max}" step="${s.step}" value="${s.d}">
            </div>
        `).join('');
        body.querySelectorAll('input[type="range"]').forEach(inp=>{
            inp.oninput=()=> document.getElementById(`val_${inp.id.split('_')[1]}`).textContent = inp.value;
        });
        document.getElementById('effectSettingsModal').style.display='flex';
    }
    document.getElementById('closeEffectSettings').onclick=()=>document.getElementById('effectSettingsModal').style.display='none';
    document.getElementById('cancelEffectSettings').onclick=()=>document.getElementById('effectSettingsModal').style.display='none';
    document.getElementById('applyEffectSettings').onclick=()=>{
        const a=getActiveLayer(); if(!a||!currentEffectConfig) return;
        saveHistory();
        const {type, cfg} = currentEffectConfig;
        let filterStr = type;
        if(cfg.settings.length){
            const val = document.getElementById(`set_${cfg.settings[0].k}`).value;
            filterStr = `${type}(${val}${cfg.settings[0].k})`;
        }
        a.effects.push({type, name:cfg.name, filter:filterStr, params:{}});
        document.getElementById('effectSettingsModal').style.display='none';
        updateLayersUI(); renderMainCanvas();
    };

    // 🔥 ASCII Логика (Полностью восстановлена)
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
    function openAsciiModal(){
        if(!getActiveLayer()) return;
        document.getElementById('asciiModal').style.display='flex';
    }
    const asciiModal=document.getElementById('asciiModal'), scaleRange=document.getElementById('asciiScale'), scaleVal=document.getElementById('scaleVal');
    scaleRange.oninput=()=>scaleVal.textContent=scaleRange.value;
    document.getElementById('closeAscii').onclick=()=>asciiModal.style.display='none';
    document.getElementById('cancelAscii').onclick=()=>asciiModal.style.display='none';
    document.getElementById('applyAscii').onclick=()=>{
        const a=getActiveLayer(); if(!a)return;
        saveHistory(); // 🔥 Сохраняем оригинал для Ctrl+Z
        const ac=renderASCII(a.canvas,{
            charSet:document.getElementById('asciiCharSet').value,
            scale:parseFloat(scaleRange.value),
            fontSize:parseInt(document.getElementById('asciiFontSize').value),
            colorMode:document.getElementById('asciiColor').checked
        });
        a.canvas.width=ac.width; a.canvas.height=ac.height;
        a.width=ac.width; a.height=ac.height;
        a.ctx.clearRect(0,0,a.canvas.width,a.canvas.height);
        a.ctx.drawImage(ac,0,0);
        a.effects.push({type:'ascii', name:'ASCII Art', filter:'none'});
        asciiModal.style.display='none';
        updateTransformInputs(); updateLayersUI(); renderMainCanvas();
    };

    // --- Инициализация и Инструменты ---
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
        document.getElementById('canvasW').value=mainCanvas.width; document.getElementById('canvasH').value=mainCanvas.height;
        document.getElementById('settingsModal').style.display='flex'; document.getElementById('applySettings').textContent='Применить';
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

    // 📱 Ввод + Фикс координат при зеркале
    function getEventPos(clientX, clientY) {
        const rect = mainCanvas.getBoundingClientRect();
        return { x: (clientX - rect.left) / viewState.scale, y: (clientY - rect.top) / viewState.scale };
    }
    function getLayerLocalCoords(p, l) {
        let cx = p.x - (l.x + l.width / 2), cy = p.y - (l.y + l.height / 2), a = -l.rotation * Math.PI / 180;
        let rx = cx * Math.cos(a) - cy * Math.sin(a);
        let ry = cx * Math.sin(a) + cy * Math.cos(a);
        if (l.flipH === -1) rx = -rx;
        if (l.flipV === -1) ry = -ry;
        return {
            displayX: rx + l.width / 2, displayY: ry + l.height / 2,
            canvasX: (rx + l.width / 2) * (l.canvas.width / l.width),
            canvasY: (ry + l.height / 2) * (l.canvas.height / l.height)
        };
    }
    function handlePointerDown(clientX, clientY) {
        if (state.tool === 'navigate') { state.isPanning = true; state.startX = clientX; state.startY = clientY; return; }
        const active = getActiveLayer(); if (!active || !active.visible) return;
        const pos = getEventPos(clientX, clientY), loc = getLayerLocalCoords(pos, active);
        if (state.tool === 'move') {
            if (Math.hypot(loc.displayX, loc.displayY) < 14) { saveHistory(); state.isRotatingLayer = true; state.startX = pos.x; state.startY = pos.y; return; }
            if (loc.displayX >= active.width - 15 && loc.displayX <= active.width + 5 && loc.displayY >= active.height - 15 && loc.displayY <= active.height + 5) { saveHistory(); state.isResizingLayer = true; state.startX = pos.x; state.startY = pos.y; }
            else if (loc.displayX >= 0 && loc.displayX <= active.width && loc.displayY >= 0 && loc.displayY <= active.height) { saveHistory(); state.isDraggingLayer = true; state.startX = pos.x; state.startY = pos.y; }
        } else if (state.tool === 'draw' || state.tool === 'eraser') {
            saveHistory(); state.isDrawing = true; active.ctx.lineCap = 'round'; active.ctx.lineJoin = 'round';
            const sr = active.canvas.width / active.width; active.ctx.lineWidth = state.brushSize * sr;
            active.ctx.globalCompositeOperation = state.tool === 'eraser' ? 'destination-out' : 'source-over';
            active.ctx.strokeStyle = state.tool === 'eraser' ? 'rgba(0,0,0,1)' : state.brushColor;
            active.ctx.beginPath(); active.ctx.moveTo(loc.canvasX, loc.canvasY);
        }
    }
    function handlePointerMove(clientX, clientY) {
        if (state.isPanning) { viewState.panX += clientX - state.startX; viewState.panY += clientY - state.startY; state.startX = clientX; state.startY = clientY; applyTransform(); return; }
        const active = getActiveLayer(); if (!active) return;
        const pos = getEventPos(clientX, clientY);
        if (state.isRotatingLayer) { const cx = active.x + active.width / 2, cy = active.y + active.height / 2; active.rotation = Math.atan2(pos.y - cy, pos.x - cx) * 180 / Math.PI + 135; renderMainCanvas(); return; }
        if (state.isDraggingLayer) { active.x += pos.x - state.startX; active.y += pos.y - state.startY; state.startX = pos.x; state.startY = pos.y; renderMainCanvas(); }
        else if (state.isResizingLayer) { const dx = pos.x - state.startX, dy = pos.y - state.startY, ang = -active.rotation * Math.PI / 180; active.width = Math.max(10, active.width + dx * Math.cos(ang) - dy * Math.sin(ang)); active.height = Math.max(10, active.height + dx * Math.sin(ang) + dy * Math.cos(ang)); state.startX = pos.x; state.startY = pos.y; updateTransformInputs(); renderMainCanvas(); }
        else if (state.isDrawing) { const loc = getLayerLocalCoords(pos, active); active.ctx.lineTo(loc.canvasX, loc.canvasY); active.ctx.stroke(); renderMainCanvas(); }
    }
    function handlePointerUp() { state.isDraggingLayer = false; state.isResizingLayer = false; state.isRotatingLayer = false; state.isPanning = false; if (state.isDrawing) { state.isDrawing = false; const a = getActiveLayer(); if (a) a.ctx.closePath(); } }

    canvasContainer.addEventListener('mousedown', e => { if(state.tool==='navigate') handlePointerDown(e.clientX, e.clientY); });
    mainCanvas.addEventListener('mousedown', e => { if(state.tool!=='navigate') handlePointerDown(e.clientX, e.clientY); });
    window.addEventListener('mousemove', e => handlePointerMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', handlePointerUp);

    let lastTouchDist = 0;
    canvasContainer.addEventListener('touchstart', e => {
        if(e.touches.length === 2) { const dx = e.touches[0].clientX - e.touches[1].clientX, dy = e.touches[0].clientY - e.touches[1].clientY; lastTouchDist = Math.hypot(dx, dy); e.preventDefault(); return; }
        handlePointerDown(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault();
    }, {passive: false});
    window.addEventListener('touchmove', e => {
        if(e.touches.length === 2) {
            const dx = e.touches[0].clientX - e.touches[1].clientX, dy = e.touches[0].clientY - e.touches[1].clientY, dist = Math.hypot(dx, dy);
            if(lastTouchDist > 0) { const rect = canvasContainer.getBoundingClientRect(), mx = (e.touches[0].clientX + e.touches[1].clientX)/2 - rect.left, my = (e.touches[0].clientY + e.touches[1].clientY)/2 - rect.top; const sc = dist / lastTouchDist, ns = Math.min(5, Math.max(0.1, viewState.scale * sc)); const cx = (mx - viewState.panX) / viewState.scale, cy = (my - viewState.panY) / viewState.scale; viewState.scale = ns; viewState.panX = mx - cx * ns; viewState.panY = my - cy * ns; applyTransform(); }
            lastTouchDist = dist; e.preventDefault(); return;
        }
        handlePointerMove(e.touches[0].clientX, e.touches[0].clientY); e.preventDefault();
    }, {passive: false});
    window.addEventListener('touchend', e => { if(e.touches.length < 2) lastTouchDist = 0; handlePointerUp(); }, {passive: false});
    canvasContainer.addEventListener('wheel', e => {
        e.preventDefault(); const rect = canvasContainer.getBoundingClientRect(), mx = e.clientX - rect.left, my = e.clientY - rect.top;
        const d = e.deltaY > 0 ? 0.9 : 1.1, ns = Math.min(5, Math.max(0.1, viewState.scale * d));
        const cx = (mx - viewState.panX) / viewState.scale, cy = (my - viewState.panY) / viewState.scale;
        viewState.scale = ns; viewState.panX = mx - cx * ns; viewState.panY = my - cy * ns; applyTransform();
    }, {passive: false});

    function togglePanel(panel){
        const isOpen=panel.classList.contains('open'); sidebar.classList.remove('open'); layersPanel.classList.remove('open');
        if(!isOpen){panel.classList.add('open'); panelOverlay.classList.add('active');} else{panelOverlay.classList.remove('active');}
    }
    document.getElementById('toggleSidebarBtn').onclick=()=>togglePanel(sidebar);
    document.getElementById('toggleLayersBtn').onclick=()=>togglePanel(layersPanel);
    panelOverlay.onclick=()=>{sidebar.classList.remove('open');layersPanel.classList.remove('open');panelOverlay.classList.remove('active');};
    canvasContainer.onclick=()=>{if(window.innerWidth<=1100){sidebar.classList.remove('open');layersPanel.classList.remove('open');panelOverlay.classList.remove('active');}};

    document.getElementById('welcomeScreen').style.display='flex';
});