// =============================================================
//                      SCRIPT DO SERVIDOR
// =============================================================

const express = require('express');
const http = require('http');
const socketIo = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = socketIo(server);

app.use(express.static(__dirname));

// --- CONSTANTES DO JOGO ---
const PORT = process.env.PORT || 3000;
const TICK_RATE = 1000 / 60;
const WORLD_WIDTH = 6000;
const WORLD_HEIGHT = 2000;
const INITIAL_PLAYER_SIZE = 60;
const INITIAL_PLAYER_SPEED = 2;
const MAX_PLAYER_SPEED = 5;
const SPEED_PER_PIXEL_OF_GROWTH = 0.05;
const GROWTH_AMOUNT = 0.2;
const KNOCKBACK_FORCE = 150;
const DUCT_TRAVEL_TIME = 1000 / 20;
const CAMOUFLAGE_COOLDOWN = 45000;
const SPRINT_COOLDOWN = 45000;
const SPRINT_DURATION = 10000;
const FOOTPRINT_INTERVAL = 30;
const ARROW_SPEED = 20;

let gameState = {};

// --- FUNÇÕES DE LÓGICA DO JOGO ---

function resetRound() {
    console.log("Reiniciando a rodada...");
    gameState.arrows = [];
    gameState.footprints = [];
    gameState.timeLeft = 120;
    gameState.startTime = 60;
    gameState.gamePhase = 'waiting';
    gameState.knockback.isOnMap = true;

    for (const id in gameState.players) {
        const player = gameState.players[id];
        player.x = WORLD_WIDTH / 2 + 500;
        player.y = WORLD_HEIGHT / 2;
        player.activeAbility = ' ';
        player.isCamouflaged = false;
        player.camouflageAvailable = true;
        player.isSprinting = false;
        player.sprintAvailable = true;
        player.isHidden = false;
        player.arrowAmmo = 0;
        player.hasKnockbackPower = false;
        player.knockbackAmmo = 5;
        player.engineerAbilityUsed = false;
        player.isInDuct = false;
    }
}

function initializeGame() {
    gameState = {
        players: {},
        arrows: [],
        footprints: [],
        gamePhase: 'waiting',
        startTime: 60,
        timeLeft: 120,
        ducts: [{ x: 3150, y: 480, width: 80, height: 80 }, { x: 1320, y: 300, width: 80, height: 80 }, { x: 3940, y: 1440, width: 80, height: 80 }],
        sunshades: [{ x: 4200, y: 1000, width: 320, height: 340 }, { x: 4350, y: 600, width: 320, height: 340 }, { x: 4440, y: 1400, width: 320, height: 340 }],
        house: { x: 200, y: 200, width: 2690, height: 900, wallThickness: 100, walls: [] },
        garage: { x: 800, y: 1200, width: 700, height: 600, wallThickness: 100, walls: [] },
        knockback: { x: 2990, y: 550, width: 30, height: 30, color: 'grey', isOnMap: true },
        seaArea: { x: 4965, y: 0, width: 1300, height: 2000 },
    };

    buildWalls(gameState.house);
    buildWalls(gameState.garage);
}

function buildWalls(structure) {
    const s = structure;
    const wt = s.wallThickness;
    s.walls = [];
    if (s === gameState.house) {
        const originalHouseWidth = 1300;
        s.walls.push({ x: s.x, y: s.y, width: s.width, height: wt });
        s.walls.push({ x: s.x, y: s.y + s.height - wt, width: s.width, height: wt });
        s.walls.push({ x: s.x, y: s.y, width: wt, height: s.height });
        s.walls.push({ x: s.x + s.width - wt, y: s.y, width: wt, height: s.height - 300 });
        s.walls.push({ x: s.x + originalHouseWidth / 2 - wt / 2, y: s.y + 200, width: wt, height: s.height / 2 - 200 });
        s.walls.push({ x: s.x + originalHouseWidth / 2 - wt / 2, y: s.y + s.height / 2 + 200, width: wt, height: s.height / 2 - 200 });
        s.walls.push({ x: s.x + originalHouseWidth / 2 + wt / 2, y: s.y + 350, width: originalHouseWidth / 2 - wt / 2, height: wt });
    } else if (s === gameState.garage) {
        s.walls.push({ x: s.x + 1200, y: s.y, width: s.width, height: wt });
        s.walls.push({ x: s.x + 1200, y: s.y + s.height - wt, width: s.width, height: wt });
        s.walls.push({ x: s.x + 1200, y: s.y, width: wt, height: s.height });
        s.walls.push({ x: s.x + s.width - wt + 1200, y: s.y, width: wt, height: s.height - 460 });
        s.walls.push({ x: s.x + s.width - wt + 1200, y: s.y + 460, width: wt, height: 70 });
    }
}

function isColliding(rect1, rect2) {
    if (!rect1 || !rect2) return false;
    const getHitbox = (rect) => {
        if (rect.id && gameState.players[rect.id]) { return { x: rect.x + rect.hitboxOffsetX, y: rect.y + rect.hitboxOffsetY, width: rect.hitboxWidth, height: rect.hitboxHeight }; }
        return rect;
    };
    const r1 = getHitbox(rect1);
    const r2 = getHitbox(rect2);
    return r1.x < r2.x + r2.width && r1.x + r1.width > r2.x && r1.y < r2.y + r2.height && r1.y + r1.height > r2.y;
}

function createNewPlayer(socket) {
    gameState.players[socket.id] = {
        id: socket.id, 
        x: WORLD_WIDTH / 2 + 500, 
        y: WORLD_HEIGHT / 2,
        width: INITIAL_PLAYER_SIZE + 120 / 4, 
        height: INITIAL_PLAYER_SIZE + 210 / 4,
        hitboxWidth: INITIAL_PLAYER_SIZE * 0.2,
        hitboxHeight: INITIAL_PLAYER_SIZE * 0.2,
        hitboxOffsetX: (INITIAL_PLAYER_SIZE - (INITIAL_PLAYER_SIZE * 0.2)) / 2,
        hitboxOffsetY: (INITIAL_PLAYER_SIZE + 40 - (INITIAL_PLAYER_SIZE * 0.2)) / 2,
        speed: INITIAL_PLAYER_SPEED, 
        rotation: 0, 
        activeAbility: ' ',
        isCamouflaged: false, 
        camouflageAvailable: true,
        isSprinting: false, 
        sprintAvailable: true,
        isHidden: false, 
        arrowAmmo: 0, 
        hasKnockbackPower: false, 
        knockbackAmmo: 5,
        engineerAbilityUsed: false, 
        isInDuct: false,
        footprintCooldown: 0, 
        inventory: [],
        input: { movement: { up: false, down: false, left: false, right: false }, mouse: { x: 0, y: 0 }, rotation: 0 }
    };
}

function updateGameState() {
    const now = Date.now();
    gameState.footprints = gameState.footprints.filter(fp => now - fp.createdAt < 5000);

    for (const id in gameState.players) {
        const player = gameState.players[id];
        const originalPos = { x: player.x, y: player.y };
        let playerMoved = false;

        if (player.footprintCooldown > 0) player.footprintCooldown--;

        if (player.input.movement.up || player.input.movement.down || player.input.movement.left || player.input.movement.right) {
            playerMoved = true;
            if (player.activeAbility === 'chameleon' && player.isCamouflaged) player.isCamouflaged = false;
            if (player.input.movement.up) player.y -= player.speed;
            if (player.input.movement.down) player.y += player.speed;
            if (player.input.movement.left) player.x -= player.speed;
            if (player.input.movement.right) player.x += player.speed;
        }

        if (player.activeAbility === 'detective' && playerMoved && player.footprintCooldown <= 0) {
            gameState.footprints.push({ x: player.x, y: player.y, width: player.width, height: player.height / 2 + 10, createdAt: now });
            player.footprintCooldown = FOOTPRINT_INTERVAL;
        }

        player.isHidden = false;
        for (const sunshade of gameState.sunshades) if (isColliding(player, sunshade)) { player.isHidden = true; break; }

        let collided = false;
        for (const wall of gameState.house.walls) if (isColliding(player, wall)) collided = true;
        for (const wall of gameState.garage.walls) if (isColliding(player, wall)) collided = true;
        if (isColliding(player, gameState.seaArea)) collided = true;
        if (player.x < 0 || player.x + player.width > WORLD_WIDTH || player.y < 0 || player.y + player.height > WORLD_HEIGHT) collided = true;
        if (collided) { player.x = originalPos.x; player.y = originalPos.y; }
    }

    gameState.arrows.forEach((arrow, index) => {
        arrow.x += Math.cos(arrow.angle) * ARROW_SPEED;
        arrow.y += Math.sin(arrow.angle) * ARROW_SPEED;
        if (arrow.x < 0 || arrow.x > WORLD_WIDTH || arrow.y < 0 || arrow.y > WORLD_HEIGHT) gameState.arrows.splice(index, 1);
    });
}

// --- GERENCIAMENTO DE CONEXÕES ---
io.on('connection', (socket) => {
    console.log('Novo jogador conectado:', socket.id);
    createNewPlayer(socket);

    socket.on('playerInput', (inputData) => {
        const player = gameState.players[socket.id];
        if (player) {
            player.input.movement = inputData.movement;
            player.rotation = inputData.rotation;
        }
    });

    socket.on('chooseAbility', (ability) => {
        const player = gameState.players[socket.id];
        if (player && player.activeAbility === ' ') {
            player.activeAbility = ability;
            if (ability === 'archer') player.arrowAmmo = 100;
        }
    });

    socket.on('playerAction', (actionData) => {
        const player = gameState.players[socket.id];
        if (!player) return;
        
        if (actionData.type === 'primary_action') {
            if (player.hasKnockbackPower && player.knockbackAmmo > 0) {
                player.knockbackAmmo--;
                gameState.arrows.push({ x: player.x + player.width / 2, y: player.y + player.height / 2, width: 0, height: 0, color: 'yellow', angle: player.rotation, ownerId: player.id });
                player.x -= Math.cos(player.rotation) * KNOCKBACK_FORCE;
                player.y -= Math.sin(player.rotation) * KNOCKBACK_FORCE;
                return;
            }
            if (player.activeAbility === 'archer' && player.arrowAmmo > 0) {
                player.arrowAmmo--;
                gameState.arrows.push({ x: player.x + player.width / 2, y: player.y + player.height / 2, width: 10, height: 10, color: 'red', angle: player.rotation, ownerId: player.id });
            }
        }
        if (actionData.type === 'ability') {
            if (player.activeAbility === 'chameleon' && player.camouflageAvailable) {
                player.isCamouflaged = true; player.camouflageAvailable = false;
                setTimeout(() => { player.camouflageAvailable = true; }, CAMOUFLAGE_COOLDOWN);
            }
            if (player.activeAbility === 'athlete' && player.sprintAvailable) {
                player.isSprinting = true; player.sprintAvailable = false;
                const originalSpeed = player.speed; player.speed *= 2;
                setTimeout(() => { player.isSprinting = false; player.speed = originalSpeed; }, SPRINT_DURATION);
                setTimeout(() => { player.sprintAvailable = true; }, SPRINT_COOLDOWN);
            }
        }
        if (actionData.type === 'interact') {
            if (player.activeAbility === 'engineer' && !player.engineerAbilityUsed && !player.isInDuct) {
                for (let i = 0; i < gameState.ducts.length; i++) {
                    if (isColliding(player, gameState.ducts[i])) {
                        player.isInDuct = true; player.engineerAbilityUsed = true;
                        const exitDuct = gameState.ducts[(i + 1) % gameState.ducts.length];
                        setTimeout(() => {
                            player.x = exitDuct.x + exitDuct.width / 2 - player.width / 2;
                            player.y = exitDuct.y + exitDuct.height / 2 - player.height / 2;
                            player.isInDuct = false;
                        }, DUCT_TRAVEL_TIME);
                        break;
                    }
                }
            }
            if (gameState.knockback.isOnMap && isColliding(player, gameState.knockback)) {
                player.hasKnockbackPower = true; player.knockbackAmmo = 5;
                gameState.knockback.isOnMap = false;
            }
        }
    });

    socket.on('disconnect', () => {
        console.log('Jogador desconectado:', socket.id);
        delete gameState.players[socket.id];
    });
});

// --- GAME LOOPS DO SERVIDOR ---
setInterval(() => {
    if (!gameState || !gameState.players) return;
    updateGameState();
    io.emit('gameStateUpdate', gameState);
}, TICK_RATE);

setInterval(() => {
    if (gameState && gameState.players && Object.keys(gameState.players).length > 0) {
        
        if (gameState.gamePhase === 'waiting') {
            if (gameState.startTime > 0) {
                gameState.startTime--;
            } else {
                gameState.gamePhase = 'running'; // Transição para a rodada principal
            }
        } else if (gameState.gamePhase === 'running') {
            if (gameState.timeLeft > 0) {
                gameState.timeLeft--;
            } else {
                resetRound();
                return;
            }

            for (const id in gameState.players) {
                const player = gameState.players[id];
                
                player.width += GROWTH_AMOUNT;
                player.height += GROWTH_AMOUNT;
                
                player.hitboxWidth = player.width * 0.2;
                player.hitboxHeight = player.height * 0.2;
                player.hitboxOffsetX = (player.width - player.hitboxWidth) / 2;
                player.hitboxOffsetY = (player.height - player.hitboxHeight) / 2;

                if (!player.isSprinting) {
                    const totalGrowth = player.width - INITIAL_PLAYER_SIZE;
                    let newSpeed = INITIAL_PLAYER_SPEED + (totalGrowth * SPEED_PER_PIXEL_OF_GROWTH);
                    player.speed = Math.min(newSpeed, MAX_PLAYER_SPEED);
                }
            }
        }
    }
}, 1000);

// --- INICIA O SERVIDOR ---
server.listen(PORT, () => {
    initializeGame();
    console.log(`🚀 Servidor do jogo rodando em http://localhost:${PORT}`);
});