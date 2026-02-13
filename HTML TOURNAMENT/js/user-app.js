/**
 * ArenaRoyale X - User Panel Application
 * All wallet credits/debits via Cloud Functions only. No client-side wallet edits.
 */

(function() {
  const { auth, db, getCurrentUser, getCurrentUserId } = AuthModule;

  let depositTimerInterval = null;
  let depositSessionExpiry = null;

  // DOM refs
  const authScreen = document.getElementById('authScreen');
  const appScreen = document.getElementById('appScreen');
  const authError = document.getElementById('authError');
  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const loginFormEl = document.getElementById('loginFormEl');
  const registerFormEl = document.getElementById('registerFormEl');

  function showError(msg) {
    authError.textContent = msg || '';
    authError.classList.toggle('visible', !!msg);
  }

  function showSection(sectionId) {
    document.querySelectorAll('.content-section').forEach(s => s.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const section = document.getElementById(sectionId);
    const navItem = document.querySelector(`[data-section="${sectionId}"]`);
    if (section) section.classList.add('active');
    if (navItem) navItem.classList.add('active');
  }

  function updateWalletDisplay(deposit, winning) {
    const d = deposit ?? 0;
    const w = winning ?? 0;
    ['headerDeposit', 'headerWinning', 'walletDeposit', 'walletWinning'].forEach((id, i) => {
      const el = document.getElementById(id);
      if (el) el.textContent = i % 2 === 0 ? d : w;
    });
  }

  function updateProfile(user) {
    if (!user) return;
    const mobileEl = document.getElementById('profileMobile');
    const roleEl = document.getElementById('profileRole');
    const statJoined = document.getElementById('statJoined');
    const statWon = document.getElementById('statWon');
    if (mobileEl) mobileEl.textContent = user.mobile || '-';
    if (roleEl) roleEl.textContent = user.role || 'User';
    const stats = user.stats || {};
    if (statJoined) statJoined.textContent = stats.tournamentsJoined ?? 0;
    if (statWon) statWon.textContent = stats.tournamentsWon ?? 0;
  }

  // Load config (QR, UPI, flags)
  async function loadConfig() {
    const snap = await db.ref('config').once('value');
    const c = snap.val() || {};
    return {
      depositEnabled: c.depositEnabled !== false,
      withdrawEnabled: c.withdrawEnabled !== false,
      minDeposit: c.minDeposit || 10,
      qrUrl: c.qrUrl || '',
      upiId: c.upiId || '-'
    };
  }

  // Auth state listener
  auth.onAuthStateChanged(async (user) => {
    if (user) {
      authScreen.style.display = 'none';
      appScreen.style.display = 'block';
      const userData = await getCurrentUser();
      if (userData) {
        updateWalletDisplay(userData.depositWallet, userData.winningWallet);
        updateProfile(userData);
      }
      setupRealtimeListeners();
      loadAnnouncements();
      loadTournaments();
      loadConfig().then(c => {
        document.getElementById('minDeposit').textContent = c.minDeposit;
        document.getElementById('depositEnabled').style.display = c.depositEnabled ? 'block' : 'none';
        document.getElementById('depositDisabled').style.display = c.depositEnabled ? 'none' : 'block';
        document.getElementById('withdrawEnabled').style.display = c.withdrawEnabled ? 'block' : 'none';
        document.getElementById('withdrawDisabled').style.display = c.withdrawEnabled ? 'none' : 'block';
      });
    } else {
      authScreen.style.display = 'flex';
      appScreen.style.display = 'none';
    }
  });

  // Realtime user + config
  function setupRealtimeListeners() {
    const uid = getCurrentUserId();
    if (!uid) return;
    db.ref(`users/${uid}`).on('value', (snap) => {
      const u = snap.val();
      if (u) {
        updateWalletDisplay(u.depositWallet, u.winningWallet);
        updateProfile({ ...u, uid });
      }
    });
  }

  // Auth forms
  document.getElementById('showRegister')?.addEventListener('click', () => {
    loginForm.style.display = 'none';
    registerForm.style.display = 'block';
    showError('');
  });
  document.getElementById('showLogin')?.addEventListener('click', () => {
    registerForm.style.display = 'none';
    loginForm.style.display = 'block';
    showError('');
  });

  loginFormEl?.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    const mobile = document.getElementById('loginMobile').value.trim();
    const password = document.getElementById('loginPassword').value;
    try {
      await AuthModule.login(mobile, password);
    } catch (err) {
      showError(err.message || 'Login failed');
    }
  });

  registerFormEl?.addEventListener('submit', async (e) => {
    e.preventDefault();
    showError('');
    const mobile = document.getElementById('regMobile').value.trim().replace(/\D/g, '');
    const password = document.getElementById('regPassword').value;
    if (mobile.length !== 10) {
      showError('Please enter a valid 10-digit mobile number');
      return;
    }
    try {
      await AuthModule.register(mobile, password);
    } catch (err) {
      showError(err.message || 'Registration failed');
    }
  });

  // Bottom nav
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => showSection(item.dataset.section));
  });

  // Logout
  document.getElementById('btnLogout')?.addEventListener('click', () => AuthModule.logout());

  // Announcements
  function loadAnnouncements() {
    db.ref('announcements').orderByChild('createdAt').limitToLast(5).on('value', (snap) => {
      const list = document.getElementById('announcements');
      if (!list) return;
      const items = [];
      snap.forEach(c => {
        const v = c.val();
        if (v && v.text) items.push(`<div class="card"><p>${v.text}</p></div>`);
      });
      list.innerHTML = items.reverse().join('');
    });
  }

  // Tournaments
  function loadTournaments() {
    const render = (snap, containerId) => {
      const list = document.getElementById(containerId);
      if (!list) return;
      const items = [];
      snap.forEach(c => {
        const t = c.val();
        if (!t || t.cancelled) return;
        const fid = c.key;
        const filled = t.slotsFilled || 0;
        const total = t.slotCount || 50;
        const pct = total ? Math.min(100, (filled / total) * 100) : 0;
        const canJoin = (t.minLevel || 1) <= 1; // Simplified level check
        items.push(`
          <div class="card tournament-card">
            <h3 class="card-title">${t.title || 'Tournament'}</h3>
            <div class="tournament-meta">
              <span>Entry: ₹${t.entryFee || 0}</span>
              <span>Prize: ₹${t.prizePool || 0}</span>
              <span>Kill: ₹${t.perKillBonus || 0}</span>
            </div>
            <div class="tournament-slots">
              ${filled}/${total} slots
              <div class="slots-bar"><div class="slots-fill" style="width:${pct}%"></div></div>
            </div>
            <button class="btn btn-primary btn-join-tournament" data-id="${fid}">Join - ₹${t.entryFee || 0}</button>
          </div>
        `);
      });
      list.innerHTML = items.join('') || '<p class="card-subtitle">No tournaments</p>';
      list.querySelectorAll('.btn-join-tournament').forEach(btn => {
        btn.addEventListener('click', () => joinTournament(btn.dataset.id));
      });
    };

    db.ref('tournaments').orderByChild('startTime').on('value', (snap) => {
      render(snap, 'homeTournaments');
      render(snap, 'tournamentsList');
    });
  }

  async function joinTournament(tid) {
    const uid = getCurrentUserId();
    if (!uid) return alert('Please login');
    const user = await getCurrentUser();
    const tSnap = await db.ref(`tournaments/${tid}`).once('value');
    const t = tSnap.val();
    if (!t || t.cancelled) return alert('Tournament not available');
    const entryFee = t.entryFee || 0;
    if ((user.depositWallet || 0) < entryFee) {
      alert('Insufficient balance. Add money to deposit wallet first.');
      return;
    }
    // Call Cloud Function to join (deducts wallet, increments slots)
    try {
      const joinTournamentFn = firebase.functions?.httpsCallable?.('joinTournament');
      if (joinTournamentFn) {
        await joinTournamentFn({ tournamentId: tid });
        alert('Joined successfully!');
      } else {
        // Fallback: write join request for admin/CF to process (dev mode)
        alert('Join via Cloud Function. Deploy functions for production.');
      }
    } catch (err) {
      alert(err.message || 'Failed to join');
    }
  }

  // Deposit flow
  document.getElementById('btnStartDeposit')?.addEventListener('click', async () => {
    const amount = parseInt(document.getElementById('depositAmount').value, 10);
    const config = await loadConfig();
    if (!config.depositEnabled) return alert('Deposits disabled');
    if (amount < config.minDeposit) return alert(`Minimum deposit ₹${config.minDeposit}`);
    document.getElementById('depositFlow').classList.add('active');
    document.getElementById('depositQR').src = config.qrUrl || '';
    document.getElementById('depositQR').style.display = config.qrUrl ? 'block' : 'none';
    document.getElementById('qrLoading').style.display = config.qrUrl ? 'none' : 'block';
    document.getElementById('depositUPI').textContent = config.upiId;
    document.getElementById('depositUTR').value = '';
    document.getElementById('depositScreenshot').value = '';
    depositSessionExpiry = Date.now() + 5 * 60 * 1000;
    startDepositTimer();
  });

  function startDepositTimer() {
    if (depositTimerInterval) clearInterval(depositTimerInterval);
    const el = document.getElementById('depositTimer');
    const tick = () => {
      const left = Math.max(0, Math.ceil((depositSessionExpiry - Date.now()) / 1000));
      const m = Math.floor(left / 60);
      const s = left % 60;
      if (el) el.textContent = `${m}:${s.toString().padStart(2,'0')}`;
      if (left <= 0) {
        clearInterval(depositTimerInterval);
        el?.classList.add('timer-expired');
        document.getElementById('depositFlow')?.classList.remove('active');
      }
    };
    tick();
    depositTimerInterval = setInterval(tick, 1000);
  }

  document.getElementById('btnSubmitDeposit')?.addEventListener('click', async () => {
    const amount = parseInt(document.getElementById('depositAmount').value, 10);
    const utr = document.getElementById('depositUTR').value.trim();
    const file = document.getElementById('depositScreenshot').files[0];
    if (!utr) return alert('Enter UTR number');
    if (!file) return alert('Upload payment screenshot');
    if (Date.now() > depositSessionExpiry) return alert('Session expired. Start again.');
    const uid = getCurrentUserId();
    if (!uid) return alert('Please login');

    // Check duplicate UTR
    const utrSnap = await db.ref('depositRequests').orderByChild('utr').equalTo(utr).once('value');
    if (utrSnap.exists()) return alert('This UTR has already been used');

    const storageRef = firebase.storage().ref(`deposits/${uid}_${Date.now()}_${file.name}`);
    await storageRef.put(file);
    const screenshotUrl = await storageRef.getDownloadURL();

    await db.ref('depositRequests').push({
      userId: uid,
      amount,
      utr,
      screenshotUrl,
      status: 'pending',
      createdAt: firebase.database.ServerValue.TIMESTAMP
    });
    document.getElementById('depositFlow').classList.remove('active');
    if (depositTimerInterval) clearInterval(depositTimerInterval);
    alert('Deposit request submitted. Wait for admin approval.');
    loadDepositHistory();
  });

  function loadDepositHistory() {
    const uid = getCurrentUserId();
    if (!uid) return;
    db.ref('depositRequests').orderByChild('userId').equalTo(uid).limitToLast(10).on('value', (snap) => {
      const list = document.getElementById('depositHistory');
      if (!list) return;
      const items = [];
      snap.forEach(c => {
        const r = c.val();
        const statusClass = r.status === 'approved' ? 'badge-approved' : r.status === 'rejected' ? 'badge-rejected' : 'badge-pending';
        items.unshift(`<div class="card" style="padding:8px;"><span class="badge ${statusClass}">${r.status}</span> ₹${r.amount} - UTR ${r.utr}</div>`);
      });
      list.innerHTML = items.join('') || '<p class="card-subtitle">No deposits</p>';
    });
  }

  // Withdraw
  document.getElementById('btnWithdraw')?.addEventListener('click', async () => {
    const amount = parseInt(document.getElementById('withdrawAmount').value, 10);
    const upi = document.getElementById('withdrawUPI').value.trim();
    const password = document.getElementById('withdrawPassword').value;
    if (!amount || amount < 1) return alert('Enter valid amount');
    if (!upi) return alert('Enter UPI ID');
    if (!password) return alert('Confirm with password');
    const user = auth.currentUser;
    if (!user) return alert('Please login');
    const credential = firebase.auth.EmailAuthProvider.credential(user.email, password);
    try {
      await user.reauthenticateWithCredential(credential);
    } catch (e) {
      return alert('Wrong password');
    }
    const userData = await getCurrentUser();
    if ((userData.winningWallet || 0) < amount) return alert('Insufficient winning balance');
    const config = await loadConfig();
    if (!config.withdrawEnabled) return alert('Withdrawals disabled');
    await db.ref('withdrawRequests').push({
      userId: user.uid,
      amount,
      upiId: upi,
      status: 'pending',
      createdAt: firebase.database.ServerValue.TIMESTAMP
    });
    alert('Withdrawal request submitted');
    document.getElementById('withdrawAmount').value = '';
    document.getElementById('withdrawUPI').value = '';
    document.getElementById('withdrawPassword').value = '';
    loadWithdrawHistory();
  });

  function loadWithdrawHistory() {
    const uid = getCurrentUserId();
    if (!uid) return;
    db.ref('withdrawRequests').orderByChild('userId').equalTo(uid).limitToLast(10).on('value', (snap) => {
      const list = document.getElementById('withdrawHistory');
      if (!list) return;
      const items = [];
      snap.forEach(c => {
        const r = c.val();
        const sc = r.status === 'paid' ? 'badge-paid' : r.status === 'processing' ? 'badge-processing' : 'badge-pending';
        items.unshift(`<div class="card" style="padding:8px;"><span class="badge ${sc}">${r.status}</span> ₹${r.amount} - ${r.upiId}</div>`);
      });
      list.innerHTML = items.join('') || '<p class="card-subtitle">No withdrawals</p>';
    });
  }

  // Load wallet section data when shown
  const walletSection = document.getElementById('sectionWallet');
  if (walletSection) {
    const obs = new MutationObserver((mutations) => {
      mutations.forEach(m => {
        if (m.target.classList.contains('active')) {
          loadDepositHistory();
          loadWithdrawHistory();
        }
      });
    });
    obs.observe(walletSection, { attributes: true, attributeFilter: ['class'] });
  }
})();
