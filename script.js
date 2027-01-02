/* =====================================
   SUPABASE AUTHENTICATION + CLOUD SYNC
===================================== */

const SUPABASE_URL = "https://thgcmvbgettvdumqovic.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_rhJRwhR2HW0lxAfFAawiYg_j9qlg6-b";

let supabaseClient = null;
let currentStudent = null;
let authMode = "login";
let cloudSaveTimer = null;
let cloudLoadComplete = false;
let passwordRecoveryMode = false;

function setAuthMessage(message, isError = false) {
  const el = document.getElementById("auth-message");
  if (el) {
    el.textContent = message;
    el.style.color = isError ? "#fb7185" : "#16d5ee";
  }
}

function showAuth() {
  document.getElementById("intro-page").classList.add("hidden");
  document.getElementById("main-content").classList.add("hidden");
  document.getElementById("auth-page").classList.remove("hidden");
  setAuthMessage("");
}

function showPasswordResetForm() {
  passwordRecoveryMode = true;

  document.getElementById("intro-page").classList.add("hidden");
  document.getElementById("main-content").classList.add("hidden");
  document.getElementById("auth-page").classList.remove("hidden");

  document.getElementById("auth-title").textContent = "Create a New Password";
  document.getElementById("auth-description").textContent =
    "Choose a new password for your JEE MASTER account.";

  document.getElementById("auth-form").classList.add("hidden");
  document.getElementById("forgot-password").classList.add("hidden");
  document.getElementById("auth-switch").classList.add("hidden");
  document.getElementById("reset-password-form").classList.remove("hidden");

  setAuthMessage("Enter and confirm your new password.");
}

async function sendPasswordReset() {
  if (!supabaseClient) {
    setAuthMessage("Connection is not ready. Refresh the page and try again.", true);
    return;
  }

  const email = document.getElementById("auth-email").value.trim();

  if (!email) {
    setAuthMessage("Enter your registered email address first.", true);
    document.getElementById("auth-email").focus();
    return;
  }

  const button = document.getElementById("forgot-password");
  button.disabled = true;
  setAuthMessage("Sending password recovery email...");

  try {
    const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin
    });

    if (error) throw error;

    setAuthMessage(
      "If an account exists for this email, a password recovery link has been sent. Check your inbox and spam folder."
    );
  } catch (error) {
    setAuthMessage(error.message || "Could not send the recovery email. Please try again.", true);
  } finally {
    button.disabled = false;
  }
}

async function handlePasswordReset(event) {
  event.preventDefault();

  if (!supabaseClient) {
    setAuthMessage("Connection is not ready. Refresh the page and try again.", true);
    return;
  }

  const newPassword = document.getElementById("new-password").value;
  const confirmPassword = document.getElementById("confirm-new-password").value;
  const submit = document.querySelector("#reset-password-form button[type='submit']");

  if (newPassword.length < 8) {
    setAuthMessage("Your new password must contain at least 8 characters.", true);
    return;
  }

  if (newPassword !== confirmPassword) {
    setAuthMessage("The passwords do not match. Please check them.", true);
    return;
  }

  submit.disabled = true;
  submit.textContent = "Updating...";

  try {
    const { error } = await supabaseClient.auth.updateUser({
      password: newPassword
    });

    if (error) throw error;

    passwordRecoveryMode = false;
    document.getElementById("reset-password-form").reset();
    document.getElementById("reset-password-form").classList.add("hidden");
    document.getElementById("auth-form").classList.remove("hidden");
    document.getElementById("forgot-password").classList.remove("hidden");
    document.getElementById("auth-switch").classList.remove("hidden");

    authMode = "login";
    document.getElementById("auth-title").textContent = "Student Login";
    document.getElementById("auth-description").textContent =
      "Your password has been updated. Log in with your new password.";
    document.getElementById("auth-submit").textContent = "Log In";
    document.getElementById("auth-switch").textContent =
      "New student? Create an account";
    document.getElementById("auth-password").value = "";
    document.getElementById("new-password").value = "";
    document.getElementById("confirm-new-password").value = "";

    await supabaseClient.auth.signOut();
    setAuthMessage("Password updated successfully. You can now log in with your new password.");
  } catch (error) {
    setAuthMessage(error.message || "Could not update your password. Request a new recovery link and try again.", true);
  } finally {
    submit.disabled = false;
    submit.textContent = "Update Password";
  }
}

function toggleAuthMode() {
  authMode = authMode === "login" ? "signup" : "login";
  const signup = authMode === "signup";

  document.getElementById("auth-title").textContent =
    signup ? "Create Student Account" : "Student Login";
  document.getElementById("auth-description").textContent =
    signup
      ? "Register with your email and create a password."
      : "Log in to access your preparation progress.";
  document.getElementById("auth-submit").textContent =
    signup ? "Create Account" : "Log In";
  document.getElementById("auth-switch").textContent =
    signup ? "Already registered? Log in" : "New student? Create an account";
  document.getElementById("auth-password").autocomplete =
    signup ? "new-password" : "current-password";

  document.getElementById("forgot-password").classList.toggle("hidden", signup);
  document.getElementById("reset-password-form").classList.add("hidden");
  document.getElementById("auth-form").classList.remove("hidden");
  setAuthMessage("");
}

async function handleAuthSubmit(event) {
  event.preventDefault();
  if (!supabaseClient) {
    setAuthMessage("Connection is not ready. Refresh the page and try again.", true);
    return;
  }
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const submit = document.getElementById("auth-submit");
  submit.disabled = true;
  submit.textContent = "Please wait...";
  setAuthMessage("");
  try {
    if (authMode === "signup") {
      const { data, error } = await supabaseClient.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin }
      });
      if (error) throw error;
      if (data.session) {
        await onStudentReady(data.user);
      } else {
        setAuthMessage("Account created. Check your email and confirm your address, then return here to log in.");
        authMode = "login";
        document.getElementById("auth-title").textContent = "Student Login";
        document.getElementById("auth-submit").textContent = "Log In";
        document.getElementById("auth-switch").textContent = "New student? Create an account";
      }
    } else {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await onStudentReady(data.user);
    }
  } catch (error) {
    setAuthMessage(error.message || "Authentication failed. Please try again.", true);
  } finally {
    submit.disabled = false;
    submit.textContent = authMode === "signup" ? "Create Account" : "Log In";
  }
}

async function onStudentReady(user) {
  currentStudent = user;
  cloudLoadComplete = false;
  const emailLabel = document.getElementById("signed-in-email");
  if (emailLabel) emailLabel.textContent = user.email || "Signed in";

  const { data, error } = await supabaseClient
    .from("student_progress")
    .select("progress")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) throw error;

  if (data && data.progress && typeof data.progress === "object") {
    progress = data.progress;
    localStorage.setItem("jeeMasterProgress", JSON.stringify(progress));
  } else {
    // Do not silently upload browser data: a shared device may contain another student's work.
    const hasLocalProgress = Object.keys(progress || {}).length > 0;
    if (hasLocalProgress && window.confirm("This account has no cloud progress yet. Do you want to copy the progress currently saved in this browser into this student account? Choose Cancel to start with an empty account.")) {
      await saveProgressToCloud();
    } else {
      progress = {};
      localStorage.setItem("jeeMasterProgress", "{}");
    }
  }
  cloudLoadComplete = true;
  document.getElementById("auth-page").classList.add("hidden");
  document.getElementById("intro-page").classList.add("hidden");
  document.getElementById("main-content").classList.remove("hidden");
  updateProNavigation();
  showDashboard();
}

async function saveProgressToCloud() {
  if (!supabaseClient || !currentStudent || !cloudLoadComplete) return;
  const { error } = await supabaseClient.from("student_progress").upsert({
    user_id: currentStudent.id,
    progress,
    updated_at: new Date().toISOString()
  }, { onConflict: "user_id" });
  if (error) console.error("Cloud progress save failed:", error.message);
}

function scheduleCloudSave() {
  if (!currentStudent || !cloudLoadComplete) return;
  clearTimeout(cloudSaveTimer);
  cloudSaveTimer = setTimeout(saveProgressToCloud, 700);
}

async function logoutStudent() {
  if (!supabaseClient) return;
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    alert("Could not log out: " + error.message);
    return;
  }
  currentStudent = null;
  cloudLoadComplete = false;
  progress = {};
  stopTimer();
  document.getElementById("main-content").classList.add("hidden");
  document.getElementById("intro-page").classList.remove("hidden");
  document.getElementById("signed-in-email").textContent = "";
}

async function initialiseSupabase() {
  if (!window.supabase || !window.supabase.createClient) {
    setAuthMessage("Supabase library did not load. Check your internet connection and refresh.", true);
    return;
  }

  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

  document.getElementById("auth-form").addEventListener("submit", handleAuthSubmit);
  document.getElementById("reset-password-form").addEventListener("submit", handlePasswordReset);

  // Listen before checking the session so a recovery link is not missed.
  supabaseClient.auth.onAuthStateChange((event, sessionData) => {
    if (event === "PASSWORD_RECOVERY") {
      showPasswordResetForm();
    }

    if (event === "SIGNED_OUT") {
      currentStudent = null;
      cloudLoadComplete = false;
    }
  });

  const { data: { session }, error } = await supabaseClient.auth.getSession();
  if (error) console.error(error);

  // Allow the recovery event from the email link to be handled first.
  await new Promise(resolve => setTimeout(resolve, 0));

  if (session && session.user && !passwordRecoveryMode) {
    await onStudentReady(session.user);
  }
}


/* =====================================
   JEE MASTER - MAIN JAVASCRIPT
===================================== */

/* ACTIVITIES */

const activities = [
  { name: "Lectures", weight: 25, color: "#9747ff" },
  { name: "PYQs", weight: 30, color: "#16d5ee" },
  { name: "DPPs", weight: 25, color: "#4ade80" },
  { name: "Short Notes", weight: 5, color: "#fb923c" },
  { name: "Revision", weight: 15, color: "#f472b6" }
];

/* SUBJECTS AND CHAPTERS */

const subjects = {
  Physics: [
    "Units and Dimensions", "Vectors", "Motion in a Straight Line",
    "Motion in a Plane", "Laws of Motion", "Work, Energy and Power",
    "Centre of Mass", "Rotational Motion", "Gravitation",
    "Mechanical Properties of Solids", "Mechanical Properties of Fluids",
    "Thermal Properties of Matter", "Thermodynamics",
    "Kinetic Theory of Gases", "Oscillations", "Waves",
    "Electrostatics", "Capacitance", "Current Electricity",
    "Moving Charges and Magnetism", "Magnetism and Matter",
    "Electromagnetic Induction", "Alternating Current",
    "Electromagnetic Waves", "Ray Optics", "Wave Optics",
    "Dual Nature of Matter", "Atoms", "Nuclei",
    "Semiconductor Electronics"
  ],

  Mathematics: [
    "Sets", "Relations and Functions", "Trigonometric Functions",
    "Complex Numbers", "Quadratic Equations",
    "Permutations and Combinations", "Binomial Theorem",
    "Sequences and Series", "Straight Lines", "Circles",
    "Conic Sections", "Limits and Continuity", "Differentiability",
    "Applications of Derivatives", "Indefinite Integration",
    "Definite Integration", "Applications of Integrals",
    "Differential Equations", "Matrices", "Determinants",
    "Vectors", "Three Dimensional Geometry", "Probability",
    "Statistics", "Mathematical Reasoning"
  ],

  "Physical Chemistry": [
    "Some Basic Concepts of Chemistry", "Atomic Structure",
    "States of Matter", "Chemical Thermodynamics",
    "Chemical Equilibrium", "Ionic Equilibrium",
    "Redox Reactions", "Solutions", "Electrochemistry",
    "Chemical Kinetics"
  ],

  "Organic Chemistry": [
    "Purification and Characterisation",
    "IUPAC Nomenclature",
    "General Organic Chemistry",
    "Isomerism",
    "Hydrocarbons",
    "Haloalkanes and Haloarenes",
    "Alcohols, Phenols and Ethers",
    "Aldehydes and Ketones",
    "Carboxylic Acids",
    "Amines",
    "Biomolecules"
  ],

  "Inorganic Chemistry": [
    "Periodic Table",
    "Chemical Bonding",
    "Coordination Compounds",
    "d and f Block Elements",
    "p Block Elements",
    "Salt Analysis"
  ]
};


/* GLOBAL VARIABLES */

let selectedSubject = "Physics";
let selectedBranch = "Physical Chemistry";

let timerInterval = null;
let remainingSeconds = 15 * 60;
let timerRunning = false;
let activeRevisionChapter = null;


/* =====================================
   STORAGE
===================================== */

function loadProgress() {
  try {
    return JSON.parse(
      localStorage.getItem("jeeMasterProgress")
    ) || {};
  } catch (error) {
    return {};
       }
}

let progress = loadProgress();

function saveProgress() {
  localStorage.setItem("jeeMasterProgress", JSON.stringify(progress));
  scheduleCloudSave();
}

function chapterKey(subject, chapter) {
  return subject + "||" + chapter;
}

function getChapterData(subject, chapter) {
  const key = chapterKey(subject, chapter);

  if (!progress[key]) {
    progress[key] = [false, false, false, false, false];
  }

  return progress[key];
}


/* =====================================
   MEMBERSHIP STATUS
===================================== */

/*
  Membership is NOT activated by clicking Get Pro.
  A verified payment system must activate membership
  securely on the server in a future integration.
*/

function isProMember() {
  return localStorage.getItem("jeeMasterProActive") === "true";
}

function updateProNavigation() {
  const proButton = document.getElementById("pro-revision-nav");

  if (proButton) {
    proButton.classList.toggle("hidden", !isProMember());
  }
}


/* =====================================
   PROGRESS CALCULATIONS
===================================== */

function chapterPercentage(subject, chapter) {
  const checks = getChapterData(subject, chapter);

  return checks.reduce((total, checked, index) => {
    return total + (
      checked ? activities[index].weight : 0
    );
  }, 0);
}

function subjectPercentage(subject) {
  const chapters = subjects[subject];

  if (!chapters || chapters.length === 0) {
    return 0;
  }

  const total = chapters.reduce((sum, chapter) => {
    return sum + chapterPercentage(subject, chapter);
  }, 0);

  return Math.round(total / chapters.length);
}

function getStatus(subject, chapter) {
  const percentage = chapterPercentage(subject, chapter);

  if (percentage === 100) return "Completed";
  if (percentage > 0) return "In Progress";

  return "Not Started";
}


/* =====================================
   PAGE NAVIGATION
===================================== */

function showIntroduction() {
  document.getElementById("intro-page").classList.remove("hidden");
  document.getElementById("auth-page").classList.add("hidden");
  document.getElementById("main-content").classList.add("hidden");
}

function startJEE() {
  if (!currentStudent) {
    showAuth();
    return;
  }
  document.getElementById("intro-page").classList.add("hidden");
  document.getElementById("auth-page").classList.add("hidden");
  document.getElementById("main-content").classList.remove("hidden");
  updateProNavigation();
  showDashboard();
}

function hideDashboardPages() {
  document.getElementById("dashboard-home").classList.add("hidden");
  document.getElementById("revision-page").classList.add("hidden");
  document.getElementById("subscription-page").classList.add("hidden");
}

function showDashboard() {
  hideDashboardPages();

  document.getElementById("dashboard-home").classList.remove("hidden");

  renderSubjects();
  renderProgressCharts();
}

function showRevision() {

  // MEMBERSHIP CHECK
  if (!isProMember()) {
    alert("Pro Revision is available with JEE MASTER Pro Membership.");
    showSubscription();
    return;
  }

  hideDashboardPages();

  document.getElementById("revision-page").classList.remove("hidden");

  renderRevision();
  renderTimer();
}

function showSubscription() {
  hideDashboardPages();

  document.getElementById("subscription-page").classList.remove("hidden");
}


/* =====================================
   SUBSCRIPTION
===================================== */

function subscribePro() {

  if (isProMember()) {
    alert("You already have Pro Membership!");
    showRevision();
    return;
  }

  alert(
    "JEE MASTER Pro Membership\n\n" +
    "Price: ₹29/month\n\n" +
    "Payment integration is not connected yet. " +
    "No payment has been made and Pro access has not been activated."
  );
}


/* =====================================
   SUBJECT DISPLAY
===================================== */

function renderSubjects() {
  const container = document.getElementById("subject-container");

  if (!container) return;

  container.innerHTML = "";

  Object.keys(subjects).forEach(subject => {

    const card = document.createElement("button");

    card.className = "subject-btn" +
      (selectedSubject === subject ? " active" : "");

    card.innerHTML = `
      <h3>${subject}</h3>
      <p>${subjects[subject].length} chapters</p>
      <p>Overall progress: ${subjectPercentage(subject)}%</p>
    `;

    card.onclick = () => openSubject(subject);

    container.appendChild(card);
  });
}

function openSubject(subject) {
  selectedSubject = subject;

  renderSubjects();

  if (subject === "Physics" || subject === "Mathematics") {
    renderChapterTable(subject);
  } else {
    renderChemistryBranches();
  }
}


/* =====================================
   CHEMISTRY BRANCHES
===================================== */

function renderChemistryBranches() {
  const area = document.getElementById("chapter-area");

  area.innerHTML = `
    <h2>Chemistry branches</h2>

    <div class="branch-buttons">
      <button onclick="openChemistryBranch('Physical Chemistry')">
        Physical
      </button>

      <button onclick="openChemistryBranch('Organic Chemistry')">
        Organic
      </button>

      <button onclick="openChemistryBranch('Inorganic Chemistry')">
        Inorganic
      </button>
    </div>

    <div id="chemistry-chapters"></div>
  `;

  openChemistryBranch(selectedBranch);
}

function openChemistryBranch(branch) {
  selectedBranch = branch;

  const container = document.getElementById("chemistry-chapters");

  if (!container) return;

  document.querySelectorAll(".branch-buttons button").forEach(button => {

    button.classList.toggle(
      "active",
      button.textContent.toLowerCase().includes(
        branch.split(" ")[0].toLowerCase()
      )
    );

  });

  renderChapterTable(branch, "chemistry-chapters");
}


/* =====================================
   CHAPTER TABLE
===================================== */

function renderChapterTable(subject, targetId = "chapter-area") {

  const container = document.getElementById(targetId);

  if (!container) return;

  let html = `
    <h2>${subject} — Chapter Tracker</h2>

    <p class="muted">
      Tick each activity when you complete it.
    </p>

    <div class="table-wrap">

      <table class="chapter-table">

        <thead>
          <tr>
            <th>Chapter</th>
            <th>Lectures<br>25%</th>
            <th>PYQs<br>30%</th>
            <th>DPPs<br>25%</th>
            <th>Short Notes<br>5%</th>
            <th>Revision<br>15%</th>
            <th>Progress</th>
            <th>Status</th>
          </tr>
        </thead>

        <tbody>
  `;

  subjects[subject].forEach((chapter, chapterIndex) => {

    const checks = getChapterData(subject, chapter);
    const percentage = chapterPercentage(subject, chapter);
    const status = getStatus(subject, chapter);

    html += `
      <tr>

        <td>${chapterIndex + 1}. ${chapter}</td>

        ${checks.map((checked, activityIndex) => `
          <td>
            <input
              type="checkbox"
              ${checked ? "checked" : ""}
              onchange="updateTask(
                '${subject}',
                '${chapter}',
                ${activityIndex},
                this.checked
              )"
            >
          </td>
        `).join("")}

        <td class="progress-text">
          ${percentage}%
        </td>

        <td class="status ${
          status === "Completed"
            ? "done"
            : status === "In Progress"
              ? "progress"
              : ""
        }">
          ${status}
        </td>

      </tr>
    `;
  });

  html += `
        </tbody>

      </table>

    </div>
  `;

  container.innerHTML = html;
}

function updateTask(subject, chapter, activityIndex, checked) {

  const checks = getChapterData(subject, chapter);

  checks[activityIndex] = checked;

  saveProgress();

  if (subject === "Physics" || subject === "Mathematics") {
    renderChapterTable(subject);
  } else {
    renderChapterTable(subject, "chemistry-chapters");
  }

  renderSubjects();
  renderProgressCharts();

  // Update revision eligibility if the member has access.
  if (isProMember()) {
    renderRevision();
  }
}


/* =====================================
   PROGRESS CHARTS
===================================== */

function getActivityPercentage(subject, activityIndex) {

  const chapters = subjects[subject];

  if (!chapters.length) return 0;

  let completed = 0;

  chapters.forEach(chapter => {

    if (getChapterData(subject, chapter)[activityIndex]) {
      completed++;
    }

  });

  return Math.round(
    (completed / chapters.length) * 100
  );
}

function renderProgressCharts() {

  const container = document.getElementById("progress-charts");

  if (!container) return;
     container.innerHTML = "";

  Object.keys(subjects).forEach(subject => {

    const overall = subjectPercentage(subject);

    let gradientParts = [];
    let currentPosition = 0;

    activities.forEach((activity, index) => {

      const percentage = getActivityPercentage(subject, index);
      const nextPosition = currentPosition + percentage / 5;

      gradientParts.push(
        `${activity.color} ${currentPosition}% ${nextPosition}%`
      );

      currentPosition = nextPosition;

    });

    if (currentPosition < 100) {
      gradientParts.push(
        `#29334b ${currentPosition}% 100%`
      );
    }

    const card = document.createElement("div");

    card.className = "chart-card";

    card.innerHTML = `
      <h3>${subject}</h3>

      <div
        class="donut"
        style="background: conic-gradient(${gradientParts.join(",")})"
      >
        <span>${overall}%</span>
      </div>

      <div class="chart-legend">

        ${activities.map((activity, index) => `
          <div>
            <span
              class="legend-dot"
              style="background:${activity.color}"
            ></span>

            ${activity.name}:
            ${getActivityPercentage(subject, index)}%
          </div>
        `).join("")}

      </div>
    `;

    container.appendChild(card);

  });
}


/* =====================================
   PRO REVISION
===================================== */

function getEligibleChapters() {

  const eligible = [];

  Object.keys(subjects).forEach(subject => {

    subjects[subject].forEach(chapter => {

      if (chapterPercentage(subject, chapter) >= 80) {

        eligible.push({
          subject,
          chapter
        });

      }

    });

  });

  return eligible;
}

function getRevisionHistory() {

  try {

    return JSON.parse(
      localStorage.getItem("jeeRevisionHistory")
    ) || [];

  } catch (error) {

    return [];

  }
}

function saveRevisionHistory(subject, chapter) {

  const history = getRevisionHistory();

  history.unshift({
    subject,
    chapter,
    date: new Date().toLocaleString()
  });

  localStorage.setItem(
    "jeeRevisionHistory",
    JSON.stringify(history)
  );
}

function renderRevision() {

  // Do not display revision content to free members.
  if (!isProMember()) return;

  const list = document.getElementById("revision-list");
  const historyContainer = document.getElementById("revision-history");

  if (!list || !historyContainer) return;

  const eligible = getEligibleChapters();

  list.innerHTML = `
    <h2>Eligible chapters</h2>

    <p class="muted">
      Complete at least 80% of a chapter to make it eligible.
    </p>

    ${
      eligible.length

        ? eligible.map((item, index) => `

          <div class="revision-item">

            <div>
              <strong>${item.chapter}</strong>

              <p class="muted">
                ${item.subject} ·
                ${chapterPercentage(item.subject, item.chapter)}%
              </p>
            </div>

            <button onclick="startRevision(${index})">
              Revise · 15 min
            </button>

          </div>

        `).join("")

        : `
          <p class="muted">
            No eligible chapters yet. Keep updating your chapter tracker.
          </p>
        `
    }
  `;

  const history = getRevisionHistory();

  historyContainer.innerHTML = `
    <h2>Revision history</h2>

    ${
      history.length

        ? history.slice(0, 15).map(item => `

          <div class="revision-item">

            <div>
              <strong>${item.chapter}</strong>
              <p class="muted">${item.subject}</p>
            </div>

            <span class="muted">${item.date}</span>

          </div>

        `).join("")

        : `
          <p class="muted">
            Your completed revision sessions will appear here.
          </p>
        `
    }
  `;
}


/* =====================================
   REVISION TIMER
===================================== */

function startRevision(index) {

  if (!isProMember()) {
    showSubscription();
    return;
  }

  const eligible = getEligibleChapters();

  const selected = eligible[index];

  if (!selected) return;

  stopTimer();

  activeRevisionChapter = selected;

  remainingSeconds = 15 * 60;
  timerRunning = false;

  renderTimer();

  document.getElementById("revision-timer").scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
}

function renderTimer() {

  const container = document.getElementById("revision-timer");

  if (!container) return;

  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;

  const timeText =
    String(minutes).padStart(2, "0") +
    ":" +
    String(seconds).padStart(2, "0");

  container.innerHTML = `

    <h2>Revision timer</h2>

    <p class="muted">

      ${
        activeRevisionChapter
          ? activeRevisionChapter.chapter +
            " · " +
            activeRevisionChapter.subject
          : "Select an eligible chapter above to begin."
      }

    </p>

    <div class="timer">
      ${timeText}
    </div>

    <div class="timer-controls">

      <button onclick="toggleTimer()">
        ${timerRunning ? "Pause" : "Start"}
      </button>

      <button onclick="resetTimer()">
        Reset
      </button>

      <button onclick="stopTimer(); renderTimer();">
        Stop
      </button>

    </div>

  `;
}

function toggleTimer() {

  if (!isProMember()) {
    showSubscription();
    return;
  }

  if (!activeRevisionChapter) {

    alert("First select a chapter from the eligible chapters list.");

    return;
  }

  if (timerRunning) {

    clearInterval(timerInterval);

    timerInterval = null;
    timerRunning = false;

    renderTimer();

    return;
  }

  timerRunning = true;

  renderTimer();

  timerInterval = setInterval(() => {

    remainingSeconds--;

    if (remainingSeconds <= 0) {

      remainingSeconds = 0;

      clearInterval(timerInterval);

      timerInterval = null;
      timerRunning = false;

      saveRevisionHistory(
        activeRevisionChapter.subject,
        activeRevisionChapter.chapter
      );

      renderTimer();
      renderRevision();

      alert("15-minute revision session completed!");

      return;
    }

    renderTimer();

  }, 1000);
}

function stopTimer() {

  clearInterval(timerInterval);

  timerInterval = null;
  timerRunning = false;
}

function resetTimer() {

  stopTimer();

  remainingSeconds = 15 * 60;

  renderTimer();
}


/* =====================================
   STARTUP
===================================== */

function initialiseJEE() {

  updateProNavigation();

  renderSubjects();

  renderProgressCharts();

  renderTimer();

  showIntroduction();
  initialiseSupabase().catch(error => {
    console.error("Supabase initialization failed:", error);
    setAuthMessage("Could not connect to the account service. Please refresh and try again.", true);
  });
}

if (document.readyState === "loading") {

  document.addEventListener(
    "DOMContentLoaded",
    initialiseJEE
  );

} else {

  initialiseJEE();

}
