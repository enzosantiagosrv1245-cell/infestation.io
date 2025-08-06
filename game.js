// =============================================================
//                      SCRIPT DO CLIENTE
// =============================================================

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const socket = io();

// --- ASSETS E CONSTANTES ---
function loadImage(src) {
    const img = new Image();
    img.src = src;
    return img;
}
const human = loadImage('Sprites/Human.png');
const box = loadImage('Sprites/Box.png');
const grass = loadImage('Sprites/Grass.png');
const street = loadImage('Sprites/Street.png');
const sand = loadImage('Sprites/Sand.png');
const sea = loadImage('Sprites/Sea.png');
const sunshade = loadImage('Sprites/Sunshade.png');
const sunshadeII = loadImage('Sprites/SunshadeII.png');
const sunshadeIII = loadImage('Sprites/SunshadeII.png');
const ductSprite = loadImage('Sprites/Duct.png');
const chest = loadImage('Sprites/Chest.png');
const WORLD_WIDTH = 6000;
const WORLD_HEIGHT = 2000;

// --- ESTADO LOCAL DO CLIENTE ---
let myId = null;
let gameState = { players: {}, arrows: [], footprints: [], timeLeft: 120, startTime: 60, gamePhase: 'waiting' };
const movement = { up: false, down: false, left: false, right: false };
let mouse = { x: 0, y: 0 };
let isMenuOpen = false;
let activeMenuTab = 'functions';

// --- COMUNICAÇÃO COM O SERVIDOR ---
socket.on('connect', () => { myId = socket.id; });
socket.on('gameStateUpdate', (serverState) => { gameState = serverState; });

// --- INPUT HANDLERS ---
window.addEventListener('keydown', function(event) {
    const key = event.key.toLowerCase();
    if (key === 'b') isMenuOpen = !isMenuOpen;
    if (isMenuOpen) return;
    switch (key) {
        case 'w': case 'arrowup': movement.up = true; break;
        case 's': case 'arrowdown': movement.down = true; break;
        case 'a': case 'arrowleft': movement.left = true; break;
        case 'd': case 'arrowright': movement.right = true; break;
        case 'e': socket.emit('playerAction', { type: 'interact' }); break;
        case 'c': socket.emit('playerAction', { type: 'ability' }); break;
    }
});
window.addEventListener('keyup', function(event) {
    const key = event.key.toLowerCase();
    switch (key) {
        case 'w': case 'arrowup': movement.up = false; break;
        case 's': case 'arrowdown': movement.down = false; break;
        case 'a': case 'arrowleft': movement.left = false; break;
        case 'd': case 'arrowright': movement.right = false; break;
    }
});
canvas.addEventListener('mousemove', function(event) {
    const rect = canvas.getBoundingClientRect();
    mouse.x = event.clientX - rect.left;
    mouse.y = event.clientY - rect.top;
});
canvas.addEventListener('mousedown', function(event) {
    if (isMenuOpen) {
        const functionsTabBtn = getFunctionsTabRect();
        const itemsTabBtn = getItensTabRect();
        if (isClickInside(mouse, functionsTabBtn)) { activeMenuTab = 'functions'; return; }
        if (isClickInside(mouse, itemsTabBtn)) { activeMenuTab = 'items'; return; }

        if (activeMenuTab === 'functions') {
            const detectiveBtn = getDetectiveButtonRect();
            const chameleonBtn = getChameleonButtonRect();
            const athleteBtn = getAthleteButtonRect();
            const archerBtn = getArcherButtonRect();
            const engineerBtn = getEngineerButtonRect();

            if (isClickInside(mouse, detectiveBtn)) socket.emit('chooseAbility', 'detective');
            else if (isClickInside(mouse, chameleonBtn)) socket.emit('chooseAbility', 'chameleon');
            else if (isClickInside(mouse, athleteBtn)) socket.emit('chooseAbility', 'athlete');
            else if (isClickInside(mouse, archerBtn)) socket.emit('chooseAbility', 'archer');
            else if (isClickInside(mouse, engineerBtn)) socket.emit('chooseAbility', 'engineer');
            else return;
            isMenuOpen = false;
        }
    } else {
        socket.emit('playerAction', { type: 'primary_action' });
    }
});

// --- FUNÇÃO DE DESENHO ---
function draw() {
    if (!myId || !gameState.players || !gameState.players[myId]) {
        ctx.fillStyle = 'black';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = 'white';
        ctx.textAlign = 'center';
        ctx.font = '30px Arial';
        ctx.fillText('Aguardando estado do jogo...', canvas.width / 2, canvas.height / 2);
        return;
    }
    const me = gameState.players[myId];
    let cameraX = me.x - canvas.width / 2;
    let cameraY = me.y - canvas.height / 2;
    cameraX = Math.max(0, Math.min(cameraX, WORLD_WIDTH - canvas.width));
    cameraY = Math.max(0, Math.min(cameraY, WORLD_HEIGHT - canvas.height));

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(-cameraX, -cameraY);

    // DESENHA MUNDO E ESTRUTURAS
    ctx.drawImage(grass, 0, 0, 3100, 2000);
    ctx.drawImage(sea, 4965, 0, 1300, 2000);
    ctx.drawImage(sand, 4080, 0, 1850, 2000);
    ctx.drawImage(street, 3090, 0, 1000, 2000);
    ctx.drawImage(chest, 2890, 500, 200, 240);

    ctx.fillStyle = '#a25f2fff';
    for (const wall of gameState.house.walls) ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
    for (const wall of gameState.garage.walls) ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
    
    // DESENHA OBJETOS DINÂMICOS
    gameState.footprints.forEach(fp => {
        const age = Date.now() - fp.createdAt;
        const opacity = Math.max(0, 0.4 * (1 - (age / 5000)));
        ctx.fillStyle = `rgba(255, 255, 255, ${opacity})`;
        ctx.fillRect(fp.x, fp.y, fp.width, fp.height);
    });
    for (const duct of gameState.ducts) ctx.drawImage(ductSprite, duct.x, duct.y, duct.width, duct.height);
    if (gameState.knockback.isOnMap) {
        ctx.fillStyle = gameState.knockback.color;
        ctx.fillRect(gameState.knockback.x, gameState.knockback.y, gameState.knockback.width, gameState.knockback.height);
    }

    // DESENHA JOGADORES
    for (const playerId in gameState.players) {
        const player = gameState.players[playerId];
        if (player.isInDuct) continue;
        if (player.isHidden && playerId !== myId) continue;
        ctx.save();
        ctx.translate(player.x + player.width / 2, player.y + player.height / 2);
        if (playerId === myId) {
            const localRotation = getPlayerAngle(player);
            ctx.rotate(localRotation);
        } else {
            ctx.rotate(player.rotation);
        }
        
        if (player.isCamouflaged) {
            ctx.drawImage(box, -player.width / 2, -player.height / 2, player.width + 30, player.height);
        } else {
            ctx.drawImage(human, -player.width / 2, -player.height / 2, player.width, player.height);
        }
        ctx.restore();
    }
    
    ctx.drawImage(sunshade, 4200, 1000, 320, 340);
    ctx.drawImage(sunshadeII, 4350, 600, 320, 340);
    ctx.drawImage(sunshadeIII, 4440, 1400, 320, 340);

    for (const arrow of gameState.arrows) {
        ctx.fillStyle = arrow.color || 'red';
        ctx.fillRect(arrow.x, arrow.y, arrow.width, arrow.height);
    }
    ctx.restore();

    // --- DESENHA A INTERFACE (HUD) ---
    ctx.font = '40px Arial';
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';

    if (gameState.gamePhase === 'waiting') {
        const seconds = gameState.startTime % 60;
        ctx.fillText(`0:${String(seconds).padStart(2, '0')}`, canvas.width / 2, 80);
        ctx.font = '30px Arial';
        ctx.fillText('Start of the round in...', canvas.width / 2, 40);
    } else { // 'running'
        const minutes = Math.floor(gameState.timeLeft / 60);
        const seconds = gameState.timeLeft % 60;
        ctx.fillText(`${minutes}:${String(seconds).padStart(2, '0')}`, canvas.width / 2, 50);
    }
    
    ctx.font = '30px Arial';
    ctx.textAlign = 'right';
    ctx.fillText(`SPEED: ${me.speed.toFixed(2)}`, canvas.width - 20, canvas.height - 10);

    ctx.textAlign = 'left';
    ctx.fillText(`SKILL: ${me.activeAbility.toUpperCase()}`, 10, canvas.height - 10);
    if (me.activeAbility === 'archer') ctx.fillText(`AMMO: ${me.arrowAmmo}`, 10, canvas.height - 50);
    
    if (me.activeAbility === 'engineer') {
        ctx.font = '24px Arial';
        const statusText = me.engineerAbilityUsed ? 'USED' : 'AVAILABLE';
        ctx.fillStyle = me.engineerAbilityUsed ? 'red' : 'lightgreen';
        ctx.fillText(`VENTS: ${statusText}`, 10, canvas.height - 50);
    }
    if (me.activeAbility === 'athlete') {
        ctx.font = '24px Arial';
        ctx.fillStyle = me.sprintAvailable ? 'lightgreen' : 'red';
        ctx.fillText(`SPRINT: ${me.sprintAvailable ? 'DONE' : 'RELOADING'}`, 10, canvas.height - 50);
    }
    if (me.activeAbility === 'chameleon') {
        ctx.font = '24px Arial';
        ctx.fillStyle = me.camouflageAvailable ? 'lightgreen' : 'red';
        ctx.fillText(`CAMOUFLAGE: ${me.camouflageAvailable ? 'DONE' : 'RELOADING'}`, 10, canvas.height - 50);
    }

    if (isMenuOpen) drawMenu();
}

// --- FUNÇÕES AUXILIARES ---
function drawMenu() {
    const me = gameState.players[myId];
    if (!me) return;
    const menuWidth = 1500, menuHeight = 900;
    const menuX = (canvas.width - menuWidth) / 2, menuY = (canvas.height - menuHeight) / 2;
    ctx.fillStyle = '#453f3fff';
    ctx.fillRect(menuX, menuY, menuWidth, menuHeight);
    ctx.strokeStyle = '#383030ff';
    ctx.lineWidth = 10;
    ctx.strokeRect(menuX, menuY, menuWidth, menuHeight);
    const functionsTabBtn = getFunctionsTabRect();
    const itemsTabBtn = getItensTabRect();
    ctx.fillStyle = '#444';
    ctx.fillRect(functionsTabBtn.x, functionsTabBtn.y, functionsTabBtn.width, functionsTabBtn.height);
    ctx.fillRect(itemsTabBtn.x, itemsTabBtn.y, itemsTabBtn.width, itemsTabBtn.height);
    ctx.fillStyle = '#383030ff';
    if (activeMenuTab === 'functions') ctx.fillRect(functionsTabBtn.x, functionsTabBtn.y, functionsTabBtn.width, functionsTabBtn.height);
    else ctx.fillRect(itemsTabBtn.x, itemsTabBtn.y, itemsTabBtn.width, itemsTabBtn.height);
    ctx.fillStyle = 'white';
    ctx.font = '30px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('SKILLS', functionsTabBtn.x + functionsTabBtn.width / 2, functionsTabBtn.y + 40);
    ctx.fillText('ITEMS', itemsTabBtn.x + itemsTabBtn.width / 2, itemsTabBtn.y + 40);

    if (activeMenuTab === 'functions') {
        ctx.font = '50px Arial';
        ctx.fillText('CHOOSE A SKILL', canvas.width / 2, menuY + 140);
        if (me.activeAbility === ' ') {
            const buttons = [
                { text: 'DETECTIVE', rect: getDetectiveButtonRect() },
                { text: 'CHAMELEON', rect: getChameleonButtonRect() },
                { text: 'ATHLETE', rect: getAthleteButtonRect() },
                { text: 'ARCHER', rect: getArcherButtonRect() },
                { text: 'ENGINEER', rect: getEngineerButtonRect() }
            ];
            ctx.font = '40px Arial';
            ctx.fillStyle = 'white';
            buttons.forEach(btn => {
                ctx.strokeRect(btn.rect.x - 10, btn.rect.y - 10, btn.rect.width + 10, btn.rect.height + 10);
                ctx.fillText(btn.text, btn.rect.x + btn.rect.width / 2, btn.rect.y + 35);
            });
        } else {
            ctx.font = '40px Arial';
            ctx.fillStyle = 'grey';
            ctx.fillText('SKILL ALREADY CHOSEN!', canvas.width / 2, canvas.height / 2);
        }
    } else if (activeMenuTab === 'items') {
        ctx.font = '50px Arial';
        ctx.fillText('ITEMS', canvas.width / 2, menuY + 140);
        ctx.font = '30px Arial';
        ctx.fillStyle = 'grey';
        ctx.fillText(me.inventory.length === 0 ? ' ' : me.inventory.join(', '), canvas.width / 2, canvas.height / 2);
    }
    ctx.font = '14px Arial';
    ctx.fillStyle = 'white';
    ctx.fillText('PRESS "B" TO CLOSE', canvas.width / 2, menuY + menuHeight - 20);
}

function isClickInside(mousePosition, rect) { return mousePosition.x > rect.x && mousePosition.x < rect.x + rect.width && mousePosition.y > rect.y && mousePosition.y < rect.y + rect.height; }

function getPlayerAngle(player) {
    if (!player) return 0;
    let cameraX = player.x - canvas.width / 2;
    let cameraY = player.y - canvas.height / 2;
    cameraX = Math.max(0, Math.min(cameraX, WORLD_WIDTH - canvas.width));
    cameraY = Math.max(0, Math.min(cameraY, WORLD_HEIGHT - canvas.height));
    const playerCenterXOnScreen = player.x - cameraX;
    const playerCenterYOnScreen = player.y - cameraY;
    const dx = mouse.x - playerCenterXOnScreen;
    const dy = mouse.y - playerCenterYOnScreen;
    return Math.atan2(dy, dx);
}

function getFunctionsTabRect() { const menuX = (canvas.width - 1500) / 2; const menuY = (canvas.height - 900) / 2; return { x: menuX + 10, y: menuY + 10, width: 200, height: 60 }; }
function getItensTabRect() { const menuX = (canvas.width - 1500) / 2; const menuY = (canvas.height - 900) / 2; return { x: menuX + 220, y: menuY + 10, width: 200, height: 60 }; }
function getDetectiveButtonRect() { const menuY = (canvas.height - 400) / 2; return { x: canvas.width / 2 - 150, y: menuY + 125, width: 300, height: 50 }; }
function getChameleonButtonRect() { const menuY = (canvas.height - 400) / 2; return { x: canvas.width / 2 - 150, y: menuY + 200, width: 300, height: 50 }; }
function getAthleteButtonRect() { const menuY = (canvas.height - 400) / 2; return { x: canvas.width / 2 - 150, y: menuY + 275, width: 300, height: 50 }; }
function getArcherButtonRect() { const menuY = (canvas.height - 400) / 2; return { x: canvas.width / 2 - 150, y: menuY + 350, width: 300, height: 50 }; }
function getEngineerButtonRect() { const menuY = (canvas.height - 400) / 2; return { x: canvas.width / 2 - 150, y: menuY + 425, width: 300, height: 50 }; }

// --- GAME LOOP ---
function gameLoop() {
    if (myId && gameState.players[myId]) {
        const me = gameState.players[myId];
        const rotation = getPlayerAngle(me);
        
        socket.emit('playerInput', { movement, mouse, rotation });
    }
    
    draw();
    requestAnimationFrame(gameLoop);
}

gameLoop();