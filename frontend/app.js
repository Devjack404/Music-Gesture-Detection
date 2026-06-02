import { HandLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0";

const video = document.getElementById("webcam");
const canvasElement = document.getElementById("output_canvas");
const canvasCtx = canvasElement.getContext("2d");
const statusText = document.getElementById("status");

let handLandmarker = undefined;
let webcamRunning = false;
let lastVideoTime = -1;
const audioPlayer = document.getElementById("audio-player");
let lastGestureTime = 0; 
const COOLDOWN_MS = 1000; // Cooldown 1 detik
let previousWristX = null;
const SWIPE_THRESHOLD = 0.08; // Angka sensitivitas. Makin kecil makin sensitif.


const songTitleUI = document.getElementById("song-title");
// Daftar lagu (Ganti dengan nama file MP3 yang kamu masukkan di folder uploads)
const playlist = [
    "../backend/uploads/Martin Garrix feat. Bonn - High On Life (Official Video).mp3",
    "../backend/uploads/Martin Garrix feat. Macklemore & Patrick Stump of Fall Out Boy - Summer Days (Lyric Video).mp3",
];
let currentSongIndex = 0;

// Fungsi untuk memutar lagu berdasarkan urutan
function playSong(index) {
    audioPlayer.src = playlist[index];
    
    // Tampilkan nama lagu di UI web
    const songName = playlist[index].split('/').pop();
    songTitleUI.innerText = "Memutar: " + songName;
    
    audioPlayer.play();
}

// --- 1. INISIALISASI MEDIAPIPE (Ringan & Cepat via GPU) ---
async function createHandLandmarker() {
    statusText.innerText = "System: Loading MediaPipe Models...";
    const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.0/wasm"
    );
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
            delegate: "GPU" // Eksekusi di GPU agar CPU tidak terbebani
        },
        runningMode: "VIDEO",
        numHands: 1 // Sesuai spesifikasi: 1 tangan saja
    });
    startCamera();
}

// --- 2. AKSES WEBCAM ---
function startCamera() {
    if (!handLandmarker) return;

    // Resolusi diatur rendah (480x360) demi FPS tinggi dan latensi < 200ms
    const constraints = { video: { width: 480, height: 360 } };

    navigator.mediaDevices.getUserMedia(constraints).then((stream) => {
        video.srcObject = stream;
        video.addEventListener("loadeddata", predictWebcam);
        webcamRunning = true;
        statusText.innerText = "System: Tracking Active";
        statusText.classList.replace("text-green-400", "text-cyan-400");
    }).catch((err) => {
        console.error("Akses kamera gagal:", err);
        statusText.innerText = "System: Camera Error / Denied!";
        statusText.classList.replace("text-green-400", "text-red-500");
    });
}

// --- 3. LOOPING REAL-TIME (Detect & Draw) ---
async function predictWebcam() {
    canvasElement.style.width = video.videoWidth + "px";
    canvasElement.style.height = video.videoHeight + "px";
    canvasElement.width = video.videoWidth;
    canvasElement.height = video.videoHeight;

    if (lastVideoTime !== video.currentTime) {
        lastVideoTime = video.currentTime;
        
        // Mulai deteksi tangan
        const startTimeMs = performance.now();
        const results = handLandmarker.detectForVideo(video, startTimeMs);

        canvasCtx.clearRect(0, 0, canvasElement.width, canvasElement.height);

        // Jika tangan terdeteksi
        if (results.landmarks && results.landmarks.length > 0) {
            for (const landmarks of results.landmarks) {
                // Gambar kerangka tangan
                drawConnectors(canvasCtx, landmarks, HAND_CONNECTIONS, { color: "#00FFFF", lineWidth: 3 });
                drawLandmarks(canvasCtx, landmarks, { color: "#FF00FF", lineWidth: 2, radius: 3 });
                
                // --- AREA LOGIKA GESTURE --
                // Ambil koordinat Ujung Jempol (Titik 4) dan Ujung Telunjuk (Titik 8)
                const thumbTip = landmarks[4];
                const indexTip = landmarks[8];

                // Hitung jarak (Euclidean Distance)
                const dx = indexTip.x - thumbTip.x;
                const dy = indexTip.y - thumbTip.y;
                const distance = Math.sqrt(dx * dx + dy * dy);

                const now = Date.now();

                // Jika jarak sangat dekat (< 0.05) berarti sedang CUBIT (PINCH)
                // Dan pastikan sudah lewat masa cooldown (1 detik)
                if (distance < 0.05 && (now - lastGestureTime > COOLDOWN_MS)) {
                    
                    statusText.innerText = "System: PINCH (Play/Pause)";
                    statusText.classList.replace("text-cyan-400", "text-yellow-400");

                    // Logika Toggle: Jika pause maka play, jika play maka pause
                    if (audioPlayer.paused) {
                        audioPlayer.play();
                    } else {
                        audioPlayer.pause();
                    }

                    // Reset waktu cooldown
                    lastGestureTime = now;
                    
                    // Kembalikan warna teks status setelah 1 detik
                    setTimeout(() => {
                        statusText.innerText = "System: Tracking Active";
                        statusText.classList.replace("text-yellow-400", "text-cyan-400");
                    }, 1000);
                }

                // --- LOGIKA SWIPE (NEXT / PREV) ---
                const wrist = landmarks[0]; // Ambil titik pergelangan tangan

                if (previousWristX !== null) {
                    const deltaX = wrist.x - previousWristX;

                    // Cek apakah pergerakan X melebihi threshold DAN cooldown sudah lewat
                    if (Math.abs(deltaX) > SWIPE_THRESHOLD && (now - lastGestureTime > COOLDOWN_MS)) {
                        
                        // Catatan: Karena kamera di-mirror (scale-x-100), arah X terbalik.
                        if (deltaX < 0) {
                            statusText.innerText = "System: SWIPE KANAN (Next Song) ->";
                            statusText.classList.replace("text-cyan-400", "text-purple-400");
                            
                            // Logika NEXT: Pindah ke lagu selanjutnya, kembali ke 0 jika sudah di ujung
                            currentSongIndex = (currentSongIndex + 1) % playlist.length;
                            playSong(currentSongIndex);
                            
                        } else {
                            statusText.innerText = "<- System: SWIPE KIRI (Prev Song)";
                            statusText.classList.replace("text-cyan-400", "text-purple-400");
                            
                            // Logika PREV: Pindah ke lagu sebelumnya
                            currentSongIndex = (currentSongIndex - 1 + playlist.length) % playlist.length;
                            playSong(currentSongIndex);
                        }

                        lastGestureTime = now; // Reset cooldown
                        
                        // Kembalikan warna teks status
                        setTimeout(() => {
                            statusText.innerText = "System: Tracking Active";
                            statusText.classList.replace("text-purple-400", "text-cyan-400");
                        }, 1000);
                    }
                }

                // --- LOGIKA VOLUME (ROTASI / KEMIRINGAN TANGAN) ---
                
                // Ambil titik pergelangan (0) dan pangkal jari tengah (9)
                const middleMCP = landmarks[9];
                
                // Hitung selisih posisi mendatarnya (Sumbu X)
                // Catatan: Karena kamera di-mirror, X arahnya terbalik.
                const tiltX = middleMCP.x - wrist.x;

                // Batas kemiringan agar tidak terlalu sensitif saat tangan diam
                const TILT_THRESHOLD = 0.15; 

                // Jika tangan miring ke KANAN (Volume Naik)
                if (tiltX < -TILT_THRESHOLD) {
                    if (audioPlayer.volume < 1.0) {
                        // Tambah volume sedikit demi sedikit (+2%) setiap frame
                        audioPlayer.volume = Math.min(1.0, audioPlayer.volume + 0.02);
                        
                        // Opsional: Tampilkan indikator di layar
                        statusText.innerText = `System: VOL UP 🔊 (${Math.round(audioPlayer.volume * 100)}%)`;
                        statusText.classList.replace("text-cyan-400", "text-blue-400");
                        
                        setTimeout(() => statusText.classList.replace("text-blue-400", "text-cyan-400"), 500);
                    }
                } 
                // Jika tangan miring ke KIRI (Volume Turun)
                else if (tiltX > TILT_THRESHOLD) {
                    if (audioPlayer.volume > 0.0) {
                        // Kurangi volume sedikit demi sedikit (-2%) setiap frame
                        audioPlayer.volume = Math.max(0.0, audioPlayer.volume - 0.02);
                        
                        // Opsional: Tampilkan indikator di layar
                        statusText.innerText = `System: VOL DOWN 🔉 (${Math.round(audioPlayer.volume * 100)}%)`;
                        statusText.classList.replace("text-cyan-400", "text-blue-400");
                        
                        setTimeout(() => statusText.classList.replace("text-blue-400", "text-cyan-400"), 500);
                    }
                }
                
                // Simpan posisi X saat ini untuk dibandingkan di frame berikutnya
                previousWristX = wrist.x;
                
            }
        }
    }

    // Panggil fungsi ini terus-menerus mengikuti refresh rate monitor
    if (webcamRunning) {
        window.requestAnimationFrame(predictWebcam);
    }
}

// Mulai Program
createHandLandmarker();