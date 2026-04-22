document.addEventListener('DOMContentLoaded', () => {
    // --- Состояние приложения ---
    const state = {
        layers: [],
        activeLayerId: null,
        tool: 'move',
        brushColor: '#0077b6',
        brushSize: 10,
        isDrawing: false,
        startX: 0, startY: 0,
        isDraggingLayer: false,
        isResizingLayer: false,
        isRotatingLayer: false,
        isPanning: false,
        editorInitialized: false
    };

    // --- Состояние просмотра (Zoom/Pan) ---
    const viewState = { scale: 1, panX: 0, panY: 0 };
    const canvasContainer = document.querySelector('.canvas-container');
    const mainCanvas = document.getElementById('mainCanvas');

    function applyTransform() {
        mainCanvas.style.transform = `translate(${viewState.panX}px, ${viewState.panY}px) scale(${viewState.scale})`;
    }

    // --- Система истории (Undo/Redo) ---
    const history = { past: [], future: [], maxSize: 15 };

    function saveHistory() {
        const snapshot = {
            activeLayerId: state.activeLayerId,
            layers: state.layers.map(layer => {
                const layerCopy = new Layer(layer.name);
                layerCopy.id = layer.id;
                layerCopy.visible = layer.visible;
                layerCopy.filter = layer.filter;
                layerCopy.x = layer.x; layerCopy.y = layer.y;
                layerCopy.width = layer.width; layerCopy.height = layer.height;
                layerCopy.rotation = layer.rotation;
                layerCopy.flipH = layer.flipH; layerCopy.flipV = layer.flipV;
                layerCopy.canvas.width = layer.canvas.width;
                layerCopy.canvas.height = layer.canvas.height;
                layerCopy.ctx.drawImage(layer.canvas, 0, 0);
                return layerCopy;
            })
        };
        history.past.push(snapshot);
        if (history.past.length > history.maxSize) history.past.shift();
        history.future = [];
    }

    function restoreState(snapshot) {
        state.layers = snapshot.layers.map(layerData => {
            const layer = new Layer(layerData.name);
            Object.assign(layer, layerData);
            layer.canvas = document.createElement('canvas');
            layer.canvas.width = layerData.canvas.width;
            layer.canvas.height = layerData.canvas.height;
            layer.ctx = layer.canvas.getContext('2d');
            layer.ctx.drawImage(layerData.canvas, 0, 0);
            return layer;
        });
        state.activeLayerId = snapshot.activeLayerId;
        updateLayersUI();
        updateTransformInputs();
        renderMainCanvas();
    }

    function undo() {
        if (history.past.length === 0) return;
        saveHistoryCurrentState(history.future);
        restoreState(history.past.pop());
    }

    function redo() {
        if (history.future.length === 0) return;
        saveHistoryCurrentState(history.past);
        restoreState(history.future.pop());
    }

    function saveHistoryCurrentState(targetArray) {
        const snapshot = {
            activeLayerId: state.activeLayerId,
            layers: state.layers.map(layer => {
                const layerCopy = new Layer(layer.name);
                Object.assign(layerCopy, layer);
                layerCopy.canvas = document.createElement('canvas');
                layerCopy.canvas.width = layer.canvas.width;
                layerCopy.canvas.height = layer.canvas.height;
                layerCopy.canvas.getContext('2d').drawImage(layer.canvas, 0, 0);
                return layerCopy;
            })
        };
        targetArray.push(snapshot);
    }

    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 'z') { e.preventDefault(); undo(); }
        if (e.ctrlKey && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) { e.preventDefault(); redo(); }
    });
    document.getElementById('undoBtn').addEventListener('click', undo);
    document.getElementById('redoBtn').addEventListener('click', redo);

    // --- Основная логика ---
    const ctx = mainCanvas.getContext('2d');
    const layersListEl = document.getElementById('layersList');

    let canvasWidth = 800;
    let canvasHeight = 600;

    class Layer {
        constructor(name, image = null) {
            this.id = Date.now() + Math.random().toString(36).substr(2, 9);
            this.name = name;
            this.visible = true;
            this.filter = 'none';
            this.x = 0; this.y = 0;
            this.rotation = 0;
            this.flipH = 1; this.flipV = 1;
            this.canvas = document.createElement('canvas');
            this.ctx = this.canvas.getContext('2d');
            
            if (image) {
                this.width = image.width;
                this.height = image.height;
                this.canvas.width = image.width;
                this.canvas.height = image.height;
                this.ctx.drawImage(image, 0, 0);
            } else {
                this.width = canvasWidth;
                this.height = canvasHeight;
                this.canvas.width = canvasWidth;
                this.canvas.height = canvasHeight;
            }
        }
    }

    function getActiveLayer() { return state.layers.find(l => l.id === state.activeLayerId); }

    function renderMainCanvas() {
        ctx.clearRect(0, 0, mainCanvas.width, mainCanvas.height);
        for (let i = state.layers.length - 1; i >= 0; i--) {
            const layer = state.layers[i];
            if (!layer.visible) continue;
            ctx.save();
            ctx.translate(layer.x + layer.width / 2, layer.y + layer.height / 2);
            ctx.rotate((layer.rotation * Math.PI) / 180);
            ctx.scale(layer.flipH, layer.flipV);
            
            if (layer.filter === 'glitch') {
                ctx.drawImage(layer.canvas, -layer.width/2, -layer.height/2, layer.width, layer.height);
                ctx.globalCompositeOperation = 'screen';
                ctx.drawImage(layer.canvas, -layer.width/2 - 3, -layer.height/2, layer.width, layer.height);
                ctx.drawImage(layer.canvas, -layer.width/2 + 3, -layer.height/2, layer.width, layer.height);
                ctx.globalCompositeOperation = 'source-over';
                const slices = 8;
                const h = layer.height / slices;
                for(let s=0; s<slices; s++) {
                    if(s % 2 === 0) {
                        ctx.drawImage(layer.canvas, 0, s*h, layer.canvas.width, h, -layer.width/2 + 6, -layer.height/2 + s*h, layer.width, h);
                    }
                }
            } else {
                ctx.filter = layer.filter;
                ctx.drawImage(layer.canvas, -layer.width / 2, -layer.height / 2, layer.width, layer.height);
            }
            ctx.restore();
        }

        const active = getActiveLayer();
        if (active && state.tool === 'move') {
            ctx.save();
            ctx.translate(active.x + active.width / 2, active.y + active.height / 2);
            ctx.rotate((active.rotation * Math.PI) / 180);
            ctx.strokeStyle = '#00b4d8';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 5]);
            ctx.strokeRect(-active.width / 2, -active.height / 2, active.width, active.height);
            
            ctx.fillStyle = '#0077b6';
            ctx.fillRect(active.width / 2 - 6, active.height / 2 - 6, 12, 12);
            
            ctx.beginPath();
            ctx.arc(-active.width / 2, -active.height / 2, 8, 0, Math.PI * 2);
            ctx.fillStyle = '#00b4d8';
            ctx.fill();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.setLineDash([]);
            ctx.stroke();
            
            ctx.restore();
        }
    }

    function updateLayersUI() {
        layersListEl.innerHTML = '';
        state.layers.forEach((layer, index) => {
            const item = document.createElement('div');
            item.className = `layer-item ${layer.id === state.activeLayerId ? 'active' : ''}`;
            item.innerHTML = `
                <div class="layer-header">
                    <i class="fas fa-eye${layer.visible ? '' : '-slash'} toggle-visibility"></i>
                    <span class="layer-name">${layer.name}</span>
                    <div class="layer-actions">
                        <i class="fas fa-pen rename-layer" title="Переименовать"></i>
                        <i class="fas fa-arrow-up move-up"></i>
                        <i class="fas fa-arrow-down move-down"></i>
                        <i class="fas fa-trash delete-layer"></i>
                    </div>
                </div>
            `;

            item.querySelector('.rename-layer').addEventListener('click', (e) => {
                e.stopPropagation();
                const nameSpan = item.querySelector('.layer-name');
                const input = document.createElement('input');
                input.type = 'text'; input.value = layer.name; input.className = 'layer-name-input';
                nameSpan.replaceWith(input); input.focus(); input.select();
                const finish = () => { layer.name = input.value.trim() || layer.name; updateLayersUI(); };
                input.addEventListener('blur', finish);
                input.addEventListener('keydown', (ev) => { if(ev.key==='Enter') input.blur(); ev.stopPropagation(); });
            });

            item.addEventListener('click', (e) => {
                if(e.target.classList.contains('fa-eye') || e.target.classList.contains('fa-eye-slash')) {
                    saveHistory(); layer.visible = !layer.visible;
                } else if(e.target.classList.contains('move-up') && index > 0) {
                    saveHistory(); [state.layers[index-1], state.layers[index]] = [state.layers[index], state.layers[index-1]];
                } else if(e.target.classList.contains('move-down') && index < state.layers.length - 1) {
                    saveHistory(); [state.layers[index+1], state.layers[index]] = [state.layers[index], state.layers[index+1]];
                } else if(e.target.classList.contains('delete-layer')) {
                    saveHistory(); state.layers.splice(index, 1);
                    if(state.activeLayerId === layer.id) state.activeLayerId = state.layers[0]?.id || null;
                } else {
                    state.activeLayerId = layer.id;
                    updateTransformInputs();
                }
                updateLayersUI();
                renderMainCanvas();
            });
            layersListEl.appendChild(item);
        });
    }

    function updateTransformInputs() {
        const active = getActiveLayer();
        const wInput = document.getElementById('layerWidth');
        const hInput = document.getElementById('layerHeight');
        if (active) {
            wInput.disabled = false; hInput.disabled = false;
            wInput.value = Math.round(active.width);
            hInput.value = Math.round(active.height);
        } else {
            wInput.disabled = true; hInput.disabled = true;
            wInput.value = ''; hInput.value = '';
        }
    }

    // --- Инициализация и Стартовый экран ---
    function initEditor(w, h) {
        mainCanvas.width = w;
        mainCanvas.height = h;
        canvasWidth = w;
        canvasHeight = h;
        document.getElementById('welcomeScreen').style.display = 'none';
        document.getElementById('settingsModal').style.display = 'none';
        document.getElementById('editorUI').style.display = 'flex';
        state.editorInitialized = true;
        viewState.scale = 1; viewState.panX = 0; viewState.panY = 0;
        applyTransform();
        renderMainCanvas();
    }

    document.getElementById('welcomeUploadBtn').onclick = () => document.getElementById('imageUpload').click();
    document.getElementById('welcomeCreateBtn').onclick = () => {
        document.getElementById('settingsModal').style.display = 'flex';
        document.getElementById('applySettings').textContent = 'Создать проект';
    };

    document.getElementById('imageUpload').addEventListener('change', function(e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function(event) {
            const img = new Image();
            img.onload = function() {
                if (!state.editorInitialized) initEditor(img.width, img.height);
                const newLayer = new Layer(`Изображение ${state.layers.length + 1}`, img);
                newLayer.x = (canvasWidth - newLayer.width) / 2;
                newLayer.y = (canvasHeight - newLayer.height) / 2;
                state.layers.unshift(newLayer);
                state.activeLayerId = newLayer.id;
                updateLayersUI(); updateTransformInputs(); renderMainCanvas();
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    });

    document.getElementById('editCanvasSizeBtn').onclick = () => {
        document.getElementById('canvasW').value = mainCanvas.width;
        document.getElementById('canvasH').value = mainCanvas.height;
        document.getElementById('settingsModal').style.display = 'flex';
        document.getElementById('applySettings').textContent = 'Применить';
    };

    document.getElementById('closeSettings').onclick = () => document.getElementById('settingsModal').style.display = 'none';
    document.getElementById('cancelSettings').onclick = () => document.getElementById('settingsModal').style.display = 'none';

    document.querySelectorAll('.preset-item').forEach(btn => {
        btn.onclick = () => {
            document.getElementById('canvasW').value = btn.dataset.w;
            document.getElementById('canvasH').value = btn.dataset.h;
        };
    });

    document.getElementById('applySettings').onclick = () => {
        const w = parseInt(document.getElementById('canvasW').value) || 800;
        const h = parseInt(document.getElementById('canvasH').value) || 600;
        const bg = document.getElementById('canvasBgType').value;
        initEditor(w, h);
        if (state.layers.length === 0) {
            const layer = new Layer("Фон", null);
            if (bg !== 'transparent') {
                layer.ctx.fillStyle = bg;
                layer.ctx.fillRect(0, 0, w, h);
            }
            state.layers.push(layer);
            state.activeLayerId = layer.id;
            updateLayersUI(); updateTransformInputs(); renderMainCanvas();
        }
    };

    // --- Инструменты и UI ---
    document.getElementById('uploadBtn').addEventListener('click', () => document.getElementById('imageUpload').click());

    document.getElementById('addLayerBtn').addEventListener('click', () => {
        saveHistory();
        const newLayer = new Layer(`Слой ${state.layers.length + 1}`);
        state.layers.unshift(newLayer);
        state.activeLayerId = newLayer.id;
        updateLayersUI(); renderMainCanvas();
    });

    document.querySelectorAll('.top-toolbar .toolbar-left button[data-tool]').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.top-toolbar .toolbar-left button[data-tool]').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.tool = btn.dataset.tool;
            canvasContainer.setAttribute('data-tool', state.tool);
            renderMainCanvas();
        });
    });

    document.getElementById('brushColor').addEventListener('input', (e) => state.brushColor = e.target.value);
    document.getElementById('brushSize').addEventListener('input', (e) => state.brushSize = parseInt(e.target.value));

    // Фильтры (исключая ASCII)
    document.getElementById('filtersList').addEventListener('click', (e) => {
        const item = e.target.closest('.effect-item');
        if (!item) return;
        if (item.id === 'asciiEffectBtn') return; // ASCII обрабатывается отдельно
        saveHistory();
        document.querySelectorAll('.effect-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        const active = getActiveLayer();
        if (active) { active.filter = item.dataset.filter; renderMainCanvas(); }
    });

    document.getElementById('layerWidth').addEventListener('change', function() {
        const active = getActiveLayer();
        if (active) { saveHistory(); active.width = parseInt(this.value); renderMainCanvas(); }
    });

    document.getElementById('layerHeight').addEventListener('change', function() {
        const active = getActiveLayer();
        if (active) { saveHistory(); active.height = parseInt(this.value); renderMainCanvas(); }
    });

    document.getElementById('rotateBtn').addEventListener('click', () => {
        const active = getActiveLayer();
        if (active) { saveHistory(); active.rotation = (active.rotation + 90) % 360; renderMainCanvas(); }
    });
    document.getElementById('flipHBtn').addEventListener('click', () => {
        const active = getActiveLayer();
        if (active) { saveHistory(); active.flipH *= -1; renderMainCanvas(); }
    });
    document.getElementById('flipVBtn').addEventListener('click', () => {
        const active = getActiveLayer();
        if (active) { saveHistory(); active.flipV *= -1; renderMainCanvas(); }
    });

    // --- Экспорт Dropdown ---
    const exportBtn = document.getElementById('exportBtn');
    const exportDropdown = document.getElementById('exportDropdown');
    
    exportBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        exportDropdown.classList.toggle('show');
    });

    document.addEventListener('click', (e) => {
        if (!exportDropdown.contains(e.target) && e.target !== exportBtn) {
            exportDropdown.classList.remove('show');
        }
    });

    function exportImage(format) {
        const prevTool = state.tool; state.tool = 'none'; renderMainCanvas();
        const tempCanvas = document.createElement('canvas');
        tempCanvas.width = mainCanvas.width;
        tempCanvas.height = mainCanvas.height;
        const tCtx = tempCanvas.getContext('2d');
        if (format === 'jpg') {
            tCtx.fillStyle = '#ffffff';
            tCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
        }
        tCtx.drawImage(mainCanvas, 0, 0);
        const link = document.createElement('a');
        link.download = `ChronoShift_Edit.${format}`;
        link.href = tempCanvas.toDataURL(`image/${format}`, format === 'jpg' ? 0.92 : undefined);
        link.click();
        state.tool = prevTool; renderMainCanvas();
        exportDropdown.classList.remove('show');
    }

    document.querySelectorAll('.export-option').forEach(opt => {
        opt.addEventListener('click', () => exportImage(opt.dataset.format));
    });

    // --- ASCII ГЕНЕРАТОР ---
    function renderASCII(sourceCanvas, options = {}) {
        const { charSet = '@%#*+=-:. ', scale = 0.2, colorMode = false, fontSize = 8 } = options;
        const w = sourceCanvas.width, h = sourceCanvas.height;
        const ctx = sourceCanvas.getContext('2d');
        const imgData = ctx.getImageData(0, 0, w, h).data;

        const asciiCanvas = document.createElement('canvas');
        const aCtx = asciiCanvas.getContext('2d');
        const charW = fontSize * 0.6, charH = fontSize;
        const cols = Math.floor(w * scale);
        const rows = Math.floor(h * scale * (charW / charH));

        asciiCanvas.width = cols * charW;
        asciiCanvas.height = rows * charH;
        aCtx.fillStyle = '#000';
        aCtx.fillRect(0, 0, asciiCanvas.width, asciiCanvas.height);
        aCtx.font = `${fontSize}px monospace`;
        aCtx.textBaseline = 'top';

        const stepX = w / cols, stepY = h / rows;
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                let r = 0, g = 0, b = 0, count = 0;
                const px = Math.floor(x * stepX), py = Math.floor(y * stepY);
                for (let dy = 0; dy < stepY; dy++) {
                    for (let dx = 0; dx < stepX; dx++) {
                        const idx = ((py + dy) * w + (px + dx)) * 4;
                        if (idx < imgData.length) {
                            r += imgData[idx]; g += imgData[idx+1]; b += imgData[idx+2]; count++;
                        }
                    }
                }
                if (count === 0) continue;
                r /= count; g /= count; b /= count;
                const brightness = (0.299 * r + 0.587 * g + 0.114 * b);
                const char = charSet[Math.floor((brightness / 255) * (charSet.length - 1))];
                aCtx.fillStyle = colorMode ? `rgb(${Math.floor(r)},${Math.floor(g)},${Math.floor(b)})` : '#0f0';
                aCtx.fillText(char, x * charW, y * charH);
            }
        }
        return asciiCanvas;
    }

    // UI ASCII Модалки
    const asciiModal = document.getElementById('asciiModal');
    const scaleRange = document.getElementById('asciiScale');
    const scaleVal = document.getElementById('scaleVal');
    scaleRange.addEventListener('input', () => scaleVal.textContent = scaleRange.value);

    document.getElementById('asciiEffectBtn').addEventListener('click', () => {
        if (!getActiveLayer()) return;
        asciiModal.style.display = 'flex';
    });
    document.getElementById('closeAscii').onclick = () => asciiModal.style.display = 'none';
    document.getElementById('cancelAscii').onclick = () => asciiModal.style.display = 'none';

    document.getElementById('applyAscii').onclick = () => {
        const active = getActiveLayer();
        if (!active) return;
        saveHistory(); // Сохраняем оригинал для Ctrl+Z

        const asciiCanvas = renderASCII(active.canvas, {
            charSet: document.getElementById('asciiCharSet').value,
            scale: parseFloat(scaleRange.value),
            fontSize: parseInt(document.getElementById('asciiFontSize').value),
            colorMode: document.getElementById('asciiColor').checked
        });

        // Заменяем слой на ASCII-версию
        active.canvas.width = asciiCanvas.width;
        active.canvas.height = asciiCanvas.height;
        active.width = asciiCanvas.width;
        active.height = asciiCanvas.height;
        active.ctx.clearRect(0, 0, active.canvas.width, active.canvas.height);
        active.ctx.drawImage(asciiCanvas, 0, 0);
        active.filter = 'none';

        asciiModal.style.display = 'none';
        updateTransformInputs();
        renderMainCanvas();
    };

    // --- Математика холста ---
    function getMousePos(evt) {
        const rect = mainCanvas.getBoundingClientRect();
        return {
            x: (evt.clientX - rect.left) / viewState.scale,
            y: (evt.clientY - rect.top) / viewState.scale
        };
    }

    function getLayerLocalCoords(pos, layer) {
        let cx = pos.x - (layer.x + layer.width / 2);
        let cy = pos.y - (layer.y + layer.height / 2);
        const angle = (-layer.rotation * Math.PI) / 180;
        const rx = cx * Math.cos(angle) - cy * Math.sin(angle);
        const ry = cx * Math.sin(angle) + cy * Math.cos(angle);
        const localDisplayX = rx + layer.width / 2;
        const localDisplayY = ry + layer.height / 2;
        return { 
            displayX: localDisplayX, displayY: localDisplayY,
            canvasX: localDisplayX * (layer.canvas.width / layer.width),
            canvasY: localDisplayY * (layer.canvas.height / layer.height)
        };
    }

    // --- Обработчики мыши ---
    canvasContainer.addEventListener('mousedown', (e) => {
        if (state.tool === 'navigate') {
            state.isPanning = true;
            state.startX = e.clientX;
            state.startY = e.clientY;
        }
    });

    mainCanvas.addEventListener('mousedown', (e) => {
        if (state.tool === 'navigate') return;

        const active = getActiveLayer();
        if (!active || !active.visible) return;
        const pos = getMousePos(e);
        const local = getLayerLocalCoords(pos, active);

        if (state.tool === 'move') {
            const distToRotate = Math.hypot(local.displayX, local.displayY);
            if (distToRotate < 14) {
                saveHistory();
                state.isRotatingLayer = true;
                state.startX = pos.x; state.startY = pos.y;
                return;
            }
            if (local.displayX >= active.width - 15 && local.displayX <= active.width + 5 &&
                local.displayY >= active.height - 15 && local.displayY <= active.height + 5) {
                saveHistory();
                state.isResizingLayer = true;
                state.startX = pos.x; state.startY = pos.y;
            } else if (local.displayX >= 0 && local.displayX <= active.width &&
                       local.displayY >= 0 && local.displayY <= active.height) {
                saveHistory();
                state.isDraggingLayer = true;
                state.startX = pos.x; state.startY = pos.y;
            }
        } else if (state.tool === 'draw' || state.tool === 'eraser') {
            saveHistory();
            state.isDrawing = true;
            active.ctx.lineCap = 'round'; active.ctx.lineJoin = 'round';
            const scaleRatio = active.canvas.width / active.width;
            active.ctx.lineWidth = state.brushSize * scaleRatio;
            if (state.tool === 'eraser') {
                active.ctx.globalCompositeOperation = 'destination-out';
                active.ctx.strokeStyle = 'rgba(0,0,0,1)';
            } else {
                active.ctx.globalCompositeOperation = 'source-over';
                active.ctx.strokeStyle = state.brushColor;
            }
            active.ctx.beginPath();
            active.ctx.moveTo(local.canvasX, local.canvasY);
        }
    });

    window.addEventListener('mousemove', (e) => {
        if (state.isPanning) {
            viewState.panX += e.clientX - state.startX;
            viewState.panY += e.clientY - state.startY;
            state.startX = e.clientX; state.startY = e.clientY;
            applyTransform();
            return;
        }

        const active = getActiveLayer();
        if (!active) return;
        const pos = getMousePos(e);

        if (state.isRotatingLayer) {
            const cx = active.x + active.width / 2;
            const cy = active.y + active.height / 2;
            const angle = Math.atan2(pos.y - cy, pos.x - cx) * 180 / Math.PI;
            active.rotation = angle + 135;
            renderMainCanvas();
            return;
        }

        if (state.isDraggingLayer) {
            active.x += (pos.x - state.startX); active.y += (pos.y - state.startY);
            state.startX = pos.x; state.startY = pos.y;
            renderMainCanvas();
        } else if (state.isResizingLayer) {
            const dx = pos.x - state.startX; const dy = pos.y - state.startY;
            const angle = (-active.rotation * Math.PI) / 180;
            const localDx = dx * Math.cos(angle) - dy * Math.sin(angle);
            const localDy = dx * Math.sin(angle) + dy * Math.cos(angle);
            active.width = Math.max(10, active.width + localDx);
            active.height = Math.max(10, active.height + localDy);
            state.startX = pos.x; state.startY = pos.y;
            updateTransformInputs(); renderMainCanvas();
        } else if (state.isDrawing) {
            const local = getLayerLocalCoords(pos, active);
            active.ctx.lineTo(local.canvasX, local.canvasY);
            active.ctx.stroke();
            renderMainCanvas();
        }
    });

    window.addEventListener('mouseup', () => {
        state.isDraggingLayer = false; state.isResizingLayer = false; state.isRotatingLayer = false; state.isPanning = false;
        if (state.isDrawing) {
            state.isDrawing = false;
            const active = getActiveLayer();
            if (active) active.ctx.closePath();
        }
    });

    canvasContainer.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = canvasContainer.getBoundingClientRect();
        const mouseX = e.clientX - rect.left;
        const mouseY = e.clientY - rect.top;

        const delta = e.deltaY > 0 ? 0.9 : 1.1;
        const newScale = Math.min(5, Math.max(0.1, viewState.scale * delta));

        const canvasX = (mouseX - viewState.panX) / viewState.scale;
        const canvasY = (mouseY - viewState.panY) / viewState.scale;

        viewState.scale = newScale;
        viewState.panX = mouseX - canvasX * viewState.scale;
        viewState.panY = mouseY - canvasY * viewState.scale;

        applyTransform();
    }, { passive: false });

    document.getElementById('welcomeScreen').style.display = 'flex';
});