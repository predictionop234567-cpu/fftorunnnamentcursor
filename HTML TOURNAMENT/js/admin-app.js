/**
 * ArenaRoyale X - Admin Panel
 * Role check: only super_admin can access. All sensitive ops protected.
 */

(function() {
  const { auth, db } = AuthModule;

  const adminAuth = document.getElementById('adminAuth');
  const adminPanel = document.getElementById('adminPanel');
  const adminAuthError = document.getElementById('adminAuthError');

  function showAdminError(msg) {
    adminAuthError.textContent = msg || '';
    adminAuthError.classList.toggle('visible', !!msg);
  }

  function getAdminLoginEmail(val) {
    const cleaned = String(val).replace(/\D/g, '');
    if (cleaned.length === 10 && /^\d{10}$/.test(cleaned)) {
      return `${cleaned}@arenaroyalex.app`;
    }
    return val;
  }

  auth.onAuthStateChanged(async (user) => {
    if (!user) {
      adminAuth.style.display = 'flex';
      adminPanel.style.display = 'none';
      return;
    }
    const snap = await db.ref(`users/${user.uid}`).once('value');
    const u = snap.val();
    const role = u?.role || '';
    if (role !== 'super_admin') {
      await auth.signOut();
      adminAuth.style.display = 'flex';
      adminPanel.style.display = 'none';
      showAdminError('Access denied. Super admin only.');
      return;
    }
    adminAuth.style.display = 'none';
    adminPanel.style.display = 'grid';
    loadDeposits();
    loadWithdrawals();
    loadConfig();
    loadTournaments();
    loadUsers();
    loadAuditLogs();
  });

  document.getElementById('adminLoginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    showAdminError('');
    const id = document.getElementById('adminLoginId').value.trim();
    const password = document.getElementById('adminLoginPassword').value;
    const email = getAdminLoginEmail(id);
    try {
      await auth.signInWithEmailAndPassword(email, password);
    } catch (err) {
      showAdminError(err.message || 'Login failed');
    }
  });

  document.getElementById('adminLogout')?.addEventListener('click', () => auth.signOut());

  document.querySelectorAll('.admin-nav').forEach(n => {
    n.addEventListener('click', (e) => {
      e.preventDefault();
      document.querySelectorAll('.admin-nav').forEach(x => x.classList.remove('active'));
      document.querySelectorAll('.admin-section').forEach(x => x.classList.remove('active'));
      n.classList.add('active');
      const section = document.getElementById('section-' + n.dataset.section);
      if (section) section.classList.add('active');
    });
  });

  async function loadConfig() {
    const snap = await db.ref('config').once('value');
    const c = snap.val() || {};
    const qr = document.getElementById('configQrUrl');
    const upi = document.getElementById('configUpiId');
    const min = document.getElementById('configMinDeposit');
    const dep = document.getElementById('configDepositEnabled');
    const with_ = document.getElementById('configWithdrawEnabled');
    if (qr) qr.value = c.qrUrl || '';
    if (upi) upi.value = c.upiId || '';
    if (min) min.value = c.minDeposit ?? 10;
    if (dep) dep.checked = c.depositEnabled !== false;
    if (with_) with_.checked = c.withdrawEnabled !== false;
  }

  document.getElementById('saveConfig')?.addEventListener('click', async () => {
    await db.ref('config').update({
      qrUrl: document.getElementById('configQrUrl').value.trim(),
      upiId: document.getElementById('configUpiId').value.trim(),
      minDeposit: parseInt(document.getElementById('configMinDeposit').value, 10) || 10,
      depositEnabled: document.getElementById('configDepositEnabled').checked,
      withdrawEnabled: document.getElementById('configWithdrawEnabled').checked
    });
    alert('Config saved');
  });

  function loadDeposits() {
    db.ref('depositRequests').orderByChild('createdAt').on('value', async (snap) => {
      const tbody = document.getElementById('depositsTableBody');
      if (!tbody) return;
      const rows = [];
      snap.forEach(c => {
        const r = c.val();
        rows.push({ rid: c.key, r });
      });
      const mobiles = await Promise.all(rows.map(({ r }) =>
        db.ref(`users/${r.userId}/mobile`).once('value').then(s => s.val())
      ));
      rows.forEach((row, i) => { row.mobile = mobiles[i] || row.r.userId; });
      tbody.innerHTML = rows.map(({ rid, r, mobile }) => `
        <tr>
          <td>${mobile || '-'}</td>
          <td>₹${r.amount}</td>
          <td>${r.utr}</td>
          <td>${r.screenshotUrl ? `<a href="${r.screenshotUrl}" target="_blank">View</a>` : '-'}</td>
          <td><span class="badge badge-${r.status}">${r.status}</span></td>
          <td>
            ${r.status === 'pending' ? `
              <button class="btn btn-sm btn-primary btn-approve-deposit" data-id="${rid}" data-amount="${r.amount}" data-uid="${r.userId}">Approve</button>
              <button class="btn btn-sm btn-danger btn-reject-deposit" data-id="${rid}">Reject</button>
            ` : '-'}
          </td>
        </tr>
      `).join('');
      tbody.querySelectorAll('.btn-approve-deposit').forEach(b => {
        b.addEventListener('click', () => approveDeposit(b.dataset.id, b.dataset.amount, b.dataset.uid));
      });
      tbody.querySelectorAll('.btn-reject-deposit').forEach(b => {
        b.addEventListener('click', () => rejectDeposit(b.dataset.id));
      });
    });
  }

  async function approveDeposit(rid, amount, uid) {
    const fn = firebase.functions?.httpsCallable?.('approveDeposit');
    if (fn) {
      try {
        await fn({ requestId: rid });
        alert('Approved. Wallet credited via Cloud Function.');
      } catch (e) {
        alert(e.message || 'Failed');
      }
    } else {
      alert('Deploy Cloud Functions to approve deposits.');
    }
  }

  async function rejectDeposit(rid) {
    await db.ref(`depositRequests/${rid}/status`).set('rejected');
    alert('Rejected');
  }

  function loadWithdrawals() {
    db.ref('withdrawRequests').orderByChild('createdAt').on('value', async (snap) => {
      const tbody = document.getElementById('withdrawalsTableBody');
      if (!tbody) return;
      const rows = [];
      snap.forEach(c => {
        const r = c.val();
        rows.push({ rid: c.key, r });
      });
      const mobiles = await Promise.all(rows.map(({ r }) =>
        db.ref(`users/${r.userId}/mobile`).once('value').then(s => s.val())
      ));
      tbody.innerHTML = rows.map(({ rid, r }, i) => `
        <tr>
          <td>${mobiles[i] || '-'}</td>
          <td>₹${r.amount}</td>
          <td>${r.upiId}</td>
          <td><span class="badge badge-${r.status}">${r.status}</span></td>
          <td>
            ${r.status === 'pending' ? `
              <button class="btn btn-sm btn-primary btn-mark-paid" data-id="${rid}" data-amount="${r.amount}" data-uid="${r.userId}">Mark Paid</button>
            ` : '-'}
          </td>
        </tr>
      `).join('');
      tbody.querySelectorAll('.btn-mark-paid').forEach(b => {
        b.addEventListener('click', () => markWithdrawPaid(b.dataset.id, b.dataset.amount, b.dataset.uid));
      });
    });
  }

  async function markWithdrawPaid(rid, amount, uid) {
    const fn = firebase.functions?.httpsCallable?.('markWithdrawPaid');
    if (fn) {
      try {
        await fn({ requestId: rid });
        await db.ref(`withdrawRequests/${rid}/status`).set('paid');
        alert('Marked paid. Balance deducted via Cloud Function.');
      } catch (e) {
        alert(e.message || 'Failed');
      }
    } else {
      alert('Deploy Cloud Functions to process withdrawals.');
    }
  }

  document.getElementById('btnAddTournament')?.addEventListener('click', () => {
    const form = document.getElementById('tournamentForm');
    form.style.display = form.style.display === 'none' ? 'block' : 'none';
  });
  document.getElementById('btnSaveTournament')?.addEventListener('click', async () => {
    const t = {
      title: document.getElementById('tTitle').value.trim() || 'Tournament',
      entryFee: parseInt(document.getElementById('tEntryFee').value, 10) || 25,
      prizePool: parseInt(document.getElementById('tPrizePool').value, 10) || 500,
      perKillBonus: parseInt(document.getElementById('tPerKill').value, 10) || 10,
      slotCount: parseInt(document.getElementById('tSlots').value, 10) || 50,
      minLevel: parseInt(document.getElementById('tMinLevel').value, 10) || 1,
      startTime: parseInt(document.getElementById('tStartTime').value, 10) || Date.now() + 3600000,
      slotsFilled: 0,
      cancelled: false
    };
    await db.ref('tournaments').push(t);
    document.getElementById('tournamentForm').style.display = 'none';
    alert('Tournament created');
  });

  function loadTournaments() {
    db.ref('tournaments').orderByChild('startTime').on('value', (snap) => {
      const list = document.getElementById('tournamentsAdminList');
      if (!list) return;
      const items = [];
      snap.forEach(c => {
        const t = c.val();
        const tid = c.key;
        if (!t) return;
        items.push(`
          <div class="card">
            <h3>${t.title || 'Untitled'}</h3>
            <p>Entry: ₹${t.entryFee} | Prize: ₹${t.prizePool} | ${t.slotsFilled || 0}/${t.slotCount || 0} slots</p>
            <button class="btn btn-sm btn-secondary btn-cancel-tournament" data-id="${tid}">Cancel</button>
          </div>
        `);
      });
      list.innerHTML = items.join('');
      list.querySelectorAll('.btn-cancel-tournament').forEach(b => {
        b.addEventListener('click', () => db.ref(`tournaments/${b.dataset.id}/cancelled`).set(true));
      });
    });
  }

  function loadUsers() {
    db.ref('users').on('value', (snap) => {
      const tbody = document.getElementById('usersTableBody');
      if (!tbody) return;
      const rows = [];
      snap.forEach(c => {
        const u = c.val();
        const uid = c.key;
        if (!u || u.role === 'super_admin') return;
        rows.push({ uid, u });
      });
      tbody.innerHTML = rows.map(({ uid, u }) => `
        <tr>
          <td>${u.mobile || '-'}</td>
          <td>₹${u.depositWallet ?? 0}</td>
          <td>₹${u.winningWallet ?? 0}</td>
          <td>${u.banned ? 'Banned' : 'Active'}</td>
          <td>
            <button class="btn btn-sm btn-danger btn-ban-user" data-uid="${uid}">Ban</button>
            <button class="btn btn-sm btn-secondary btn-edit-wallet" data-uid="${uid}">Edit Wallet</button>
          </td>
        </tr>
      `).join('');
    });
  }

  function loadAuditLogs() {
    db.ref('auditLogs').limitToLast(50).on('value', (snap) => {
      const list = document.getElementById('auditLogsList');
      if (!list) return;
      const items = [];
      snap.forEach(c => {
        const a = c.val();
        items.unshift(`<div class="card" style="padding:8px; font-size:0.8rem;">${a.action} | User: ${a.affectedUserId} | ${a.oldBalance} → ${a.newBalance} | ${new Date(a.timestamp).toLocaleString()}</div>`);
      });
      list.innerHTML = items.join('') || '<p>No logs</p>';
    });
  }
})();
