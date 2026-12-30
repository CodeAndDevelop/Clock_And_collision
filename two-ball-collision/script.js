// Get the canvas and its drawing context
let canvas = document.getElementById("myCanvas");
let ctx = canvas.getContext("2d");

// Create the first ball
let ball1 = {
    x: 150,
    y: 150,
    radius: 25,
    speedX: 3,
    speedY: 2,
    color: "red"
};

// Create the second ball
let ball2 = {
    x: 450,
    y: 150,
    radius: 25,
    speedX: -3,
    speedY: -2,
    color: "blue"
};

// Draw one ball
function drawBall(ball) {
    ctx.beginPath();

    ctx.arc(
        ball.x,
        ball.y,
        ball.radius,
        0,
        Math.PI * 2
    );

    ctx.fillStyle = ball.color;
    ctx.fill();

    ctx.closePath();
}

// Move a ball and make it bounce off the canvas walls
function moveBall(ball) {
    ball.x = ball.x + ball.speedX;
    ball.y = ball.y + ball.speedY;

    // Check the left and right walls
    if (ball.x + ball.radius > canvas.width ||
        ball.x - ball.radius < 0) {
        ball.speedX = -ball.speedX;
    }

    // Check the top and bottom walls
    if (ball.y + ball.radius > canvas.height ||
        ball.y - ball.radius < 0) {
        ball.speedY = -ball.speedY;
    }
}

// Check whether the two balls are touching
function checkCollision() {
    let dx = ball2.x - ball1.x;
    let dy = ball2.y - ball1.y;

    // Calculate the distance between the ball centers
    let distance = Math.sqrt(dx * dx + dy * dy);

    if (distance <= ball1.radius + ball2.radius) {
        // Swap their movement directions
        let tempX = ball1.speedX;
        let tempY = ball1.speedY;

        ball1.speedX = ball2.speedX;
        ball1.speedY = ball2.speedY;

        ball2.speedX = tempX;
        ball2.speedY = tempY;
    }
}

// Run the animation
function animate() {
    // Clear the previous frame
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Move the balls
    moveBall(ball1);
    moveBall(ball2);

    // Check for a collision
    checkCollision();

    // Draw the balls in their new positions
    drawBall(ball1);
    drawBall(ball2);

    // Ask the browser to draw the next frame
    requestAnimationFrame(animate);
}

// Start the animation
animate();
