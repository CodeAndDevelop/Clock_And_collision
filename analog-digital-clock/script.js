function updateClock() {
    // Get the current time
    let now = new Date();

    let hours = now.getHours();
    let minutes = now.getMinutes();
    let seconds = now.getSeconds();

    // Calculate the angles for the clock hands
    let hourAngle = (hours % 12) * 30 + minutes * 0.5;
    let minuteAngle = minutes * 6;
    let secondAngle = seconds * 6;

    // Rotate the analog clock hands
    document.getElementById("hour").style.transform =
        "translateX(-50%) rotate(" + hourAngle + "deg)";

    document.getElementById("minute").style.transform =
        "translateX(-50%) rotate(" + minuteAngle + "deg)";

    document.getElementById("second").style.transform =
        "translateX(-50%) rotate(" + secondAngle + "deg)";

    // Show the time in digital format
    let time =
        String(hours).padStart(2, "0") + ":" +
        String(minutes).padStart(2, "0") + ":" +
        String(seconds).padStart(2, "0");

    document.getElementById("digital").textContent = time;
}

// Update the clock every second
updateClock();
setInterval(updateClock, 1000);
