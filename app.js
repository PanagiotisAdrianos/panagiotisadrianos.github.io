(function(){
  'use strict';

  // ---------- data that never changes ----------
  var LS = 'ta-exoda-mou-pwa';
  var CAT_KEYS = ['food', 'coffee', 'super', 'transport', 'bills', 'fun', 'shop', 'other'];
  var CAT_COLORS = {food:'#e07a2f', coffee:'#9a6440', super:'#3f8f4f', transport:'#2f6fbf', bills:'#7b4fc4', fun:'#d0457a', shop:'#c49a1a', other:'#6f7d79'};

  // ---------- translations ----------
  var STR = {
    el: {
      locale: 'el-GR', dec: ',',
      cats: {food:'Φαγητό', coffee:'Καφές', super:'Σούπερ μάρκετ', transport:'Μετακίνηση', bills:'Λογαριασμοί', fun:'Διασκέδαση', shop:'Ψώνια', other:'Άλλο'},
      langBtn: 'EN', langBtnLabel: 'Switch to English',
      periodsAria: 'Τα έξοδά σου τώρα', pToday: 'Σήμερα', pWeek: 'Αυτή την εβδομάδα', pMonth: 'Αυτόν τον μήνα',
      catsTitle: 'Ανά κατηγορία', weekTitle: 'Αυτή η εβδομάδα, ανά ημέρα', navAria: 'Πλοήγηση', navSum: 'Σύνοψη', navList: 'Έξοδα', navAdd: 'Νέο έξοδο', navSubs: 'Πάγια', navBackup: 'Αντίγραφο',
      monthSummary: 'Σύνοψη μήνα', prevMonth: 'Προηγούμενος μήνας', nextMonth: 'Επόμενος μήνας',
      spent: 'Ξόδεψες', loading: 'Φόρτωση…', count: function(n){ return n === 1 ? '1 έξοδο' : n + ' έξοδα'; }, noneMonth: 'Κανένα έξοδο αυτόν τον μήνα',
      budgetLabel: 'Μηνιαίος προϋπολογισμός σε ευρώ', budgetPh: 'π.χ. 400', save: 'Αποθήκευση', cancel: 'Άκυρο',
      budget: 'Προϋπολογισμός', left: 'Απομένουν', over: 'Ξεπέρασες κατά', changeBudget: 'Αλλαγή προϋπολογισμού', setBudget: 'Όρισε μηνιαίο προϋπολογισμό',
      goalsSet: 'Όρισε στόχους', goalsChange: 'Αλλαγή στόχων', goalsTitle: 'Στόχος κάθε μήνα', goalsHint: 'Άφησε κενό όπου δεν θέλεις στόχο.', goalsSaved: 'Οι στόχοι αποθηκεύτηκαν',
      goalOf: 'από', goalOver: 'Πάνω κατά', goalsSpent: function(a){ return 'Αυτόν τον μήνα: ' + a; },
      goalsSum: function(a, b){ return 'Σύνολο στόχων: <strong>' + a + '</strong>' + (b ? ' · Προϋπολογισμός: <strong>' + b + '</strong>' : ''); },
      newExp: 'Νέο έξοδο', editExp: 'Επεξεργασία εξόδου', recentAria: 'Πρόσφατα έξοδα για γρήγορη καταχώριση',
      amountLabel: 'Ποσό σε ευρώ', amountPh: '0,00', catAria: 'Κατηγορία',
      note: 'Περιγραφή (προαιρετικά)', notePh: 'π.χ. Καφές με παρέα', date: 'Ημερομηνία',
      add: 'Προσθήκη εξόδου', saveChanges: 'Αποθήκευση αλλαγών',
      listAria: 'Έξοδα του μήνα',
      firstHint: function(m){ return 'Γράψε το πρώτο σου έξοδο για ' + m + ' στη φόρμα από πάνω.'; },
      noneFor: function(m){ return 'Δεν υπάρχουν έξοδα για ' + m + '.'; },
      today: 'Σήμερα', yesterday: 'Χθες', edit: 'Επεξεργασία', del: 'Διαγραφή', sure: 'Σίγουρα;', confirmDel: 'Επιβεβαίωση διαγραφής',
      csv: 'Λήψη του μήνα ως CSV', csvHead: 'Ημερομηνία;Κατηγορία;Περιγραφή;Ποσό',
      backupTitle: 'Αντίγραφο ασφαλείας', backupSave: 'Αποθήκευση αντιγράφου', restore: 'Επαναφορά από αρχείο',
      lastBackup: function(d){ return 'Τελευταίο αντίγραφο: ' + d + '.'; },
      backupOld: ' Πάρε καινούριο, έχει περάσει πάνω από μία εβδομάδα.',
      backupNever: 'Τα έξοδα μένουν μόνο σε αυτό το κινητό. Αν το αλλάξεις ή σβήσεις τα δεδομένα του browser, χάνονται. Αποθήκευε αντίγραφο κάθε λίγες μέρες (π.χ. στο Google Drive).',
      errAmount: 'Γράψε ένα ποσό μεγαλύτερο από το μηδέν, π.χ. 3,50.', errBig: 'Το ποσό είναι πολύ μεγάλο. Έλεγξε τα ψηφία.',
      added: function(a){ return 'Προστέθηκε ' + a; }, saved: 'Οι αλλαγές αποθηκεύτηκαν', deleted: 'Το έξοδο διαγράφηκε',
      backupDone: 'Το αντίγραφο αποθηκεύτηκε',
      restored: function(n){ return n === 1 ? 'Επαναφέρθηκε 1 έξοδο' : 'Επαναφέρθηκαν ' + n + ' έξοδα'; },
      restoredNone: 'Όλα τα έξοδα του αρχείου υπάρχουν ήδη', badFile: 'Αυτό το αρχείο δεν είναι αντίγραφο της εφαρμογής.',
      storageFail: 'Η αποθήκευση απέτυχε: ο χώρος του κινητού μπορεί να είναι γεμάτος.',
      installText: 'Βάλε την εφαρμογή στο κινητό σου για να ανοίγει με ένα πάτημα, και χωρίς internet.', install: 'Εγκατάσταση',
      iosInstall: 'Για εγκατάσταση: πάτα <b>Κοινοποίηση</b> και μετά <b>Προσθήκη στην οθόνη Αφετηρίας</b>.',
      repeat: 'Συνδρομή: να μπαίνει μόνο του κάθε μήνα', subTag: 'Συνδρομή',
      subsTitle: 'Συνδρομές και πάγια', subsHint: 'Μπαίνουν μόνα τους κάθε μήνα, την ίδια μέρα. Δεν χρειάζεται να τα ξαναγράψεις.',
      subsNone: 'Δεν έχεις συνδρομές ακόμα. Όταν γράφεις ένα έξοδο (π.χ. ενοίκιο, Netflix), τσέκαρε «Συνδρομή» και θα μπαίνει μόνο του κάθε μήνα.',
      subEvery: function(d){ return 'κάθε μήνα στις ' + d; }, subsTotal: function(m){ return 'Σύνολο κάθε μήνα: ' + m; },
      stop: 'Διακοπή', stopSure: 'Σίγουρα;',
      subAdded: function(a){ return 'Προστέθηκε η συνδρομή ' + a + '. Θα μπαίνει κάθε μήνα.'; },
      subStopped: 'Η συνδρομή σταμάτησε. Όσα έχουν ήδη μπει, μένουν.',
      autoPosted: function(n){ return n === 1 ? 'Μπήκε αυτόματα 1 συνδρομή' : 'Μπήκαν αυτόματα ' + n + ' συνδρομές'; },
      cmpSoFar: 'Ίδια μέρα τον προηγούμενο μήνα', cmpPrev: 'Προηγούμενος μήνας', cmpBig: 'Μεγαλύτερη αλλαγή'
    },
    en: {
      locale: 'en-IE', dec: '.',
      cats: {food:'Food', coffee:'Coffee', super:'Groceries', transport:'Transport', bills:'Bills', fun:'Going out', shop:'Shopping', other:'Other'},
      langBtn: 'ΕΛ', langBtnLabel: 'Αλλαγή σε Ελληνικά',
      periodsAria: 'Your spending right now', pToday: 'Today', pWeek: 'This week', pMonth: 'This month',
      catsTitle: 'By category', weekTitle: 'This week, by day', navAria: 'Navigation', navSum: 'Summary', navList: 'Expenses', navAdd: 'New expense', navSubs: 'Bills', navBackup: 'Backup',
      monthSummary: 'Month summary', prevMonth: 'Previous month', nextMonth: 'Next month',
      spent: 'You spent', loading: 'Loading…', count: function(n){ return n === 1 ? '1 expense' : n + ' expenses'; }, noneMonth: 'No expenses this month',
      budgetLabel: 'Monthly budget in euros', budgetPh: 'e.g. 400', save: 'Save', cancel: 'Cancel',
      budget: 'Budget', left: 'Left', over: 'Over by', changeBudget: 'Change budget', setBudget: 'Set a monthly budget',
      goalsSet: 'Set goals', goalsChange: 'Change goals', goalsTitle: 'Goal for every month', goalsHint: 'Leave a category empty for no goal.', goalsSaved: 'Goals saved',
      goalOf: 'of', goalOver: 'Over by', goalsSpent: function(a){ return 'This month: ' + a; },
      goalsSum: function(a, b){ return 'Goals total: <strong>' + a + '</strong>' + (b ? ' · Budget: <strong>' + b + '</strong>' : ''); },
      newExp: 'New expense', editExp: 'Edit expense', recentAria: 'Recent expenses for quick entry',
      amountLabel: 'Amount in euros', amountPh: '0.00', catAria: 'Category',
      note: 'Description (optional)', notePh: 'e.g. Coffee with friends', date: 'Date',
      add: 'Add expense', saveChanges: 'Save changes',
      listAria: 'This month’s expenses',
      firstHint: function(m){ return 'Add your first expense for ' + m + ' using the form above.'; },
      noneFor: function(m){ return 'No expenses in ' + m + '.'; },
      today: 'Today', yesterday: 'Yesterday', edit: 'Edit', del: 'Delete', sure: 'Sure?', confirmDel: 'Confirm delete',
      csv: 'Download this month as CSV', csvHead: 'Date;Category;Description;Amount',
      backupTitle: 'Backup', backupSave: 'Save a backup', restore: 'Restore from file',
      lastBackup: function(d){ return 'Last backup: ' + d + '.'; },
      backupOld: ' Make a new one — it’s been more than a week.',
      backupNever: 'Your expenses live only on this phone. If you switch phones or clear the browser’s data, they’re gone. Save a backup every few days (e.g. to Google Drive).',
      errAmount: 'Enter an amount greater than zero, e.g. 3.50.', errBig: 'That amount is too large. Check the digits.',
      added: function(a){ return 'Added ' + a; }, saved: 'Changes saved', deleted: 'Expense deleted',
      backupDone: 'Backup saved',
      restored: function(n){ return n === 1 ? 'Restored 1 expense' : 'Restored ' + n + ' expenses'; },
      restoredNone: 'Every expense in that file is already here', badFile: 'That file isn’t a Pocketfold backup.',
      storageFail: 'Saving failed: your phone’s storage may be full.',
      installText: 'Install the app so it opens with one tap, even offline.', install: 'Install',
      iosInstall: 'To install: tap <b>Share</b>, then <b>Add to Home Screen</b>.',
      repeat: 'Subscription: add it automatically every month', subTag: 'Subscription',
      subsTitle: 'Subscriptions & fixed costs', subsHint: 'Added automatically every month on the same day. No need to enter them again.',
      subsNone: 'No subscriptions yet. When you add an expense (e.g. rent, Netflix), tick “Subscription” and it will be added every month.',
      subEvery: function(d){ return 'every month on day ' + d; }, subsTotal: function(m){ return 'Total per month: ' + m; },
      stop: 'Stop', stopSure: 'Sure?',
      subAdded: function(a){ return 'Subscription added: ' + a + '. It will repeat every month.'; },
      subStopped: 'Subscription stopped. Entries already added stay.',
      autoPosted: function(n){ return n === 1 ? '1 subscription added automatically' : n + ' subscriptions added automatically'; },
      cmpSoFar: 'Same day last month', cmpPrev: 'Previous month', cmpBig: 'Biggest change'
    }
  };

  // ---------- helpers ----------
  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s).replace(/[&<>"']/g, function(ch){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]; }); }
  function pad(n){ return String(n).padStart(2, '0'); }
  function ymd(d){ return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today(){ return ymd(new Date()); }
  function dateOf(s){ var p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2] || 1); }
  // κρατάει μόνο γνωστές κατηγορίες με θετικό ποσό (σε λεπτά)
  function cleanGoals(g){
    var out = {};
    CAT_KEYS.forEach(function(k){ var v = g && g[k]; if (typeof v === 'number' && isFinite(v) && v > 0) out[k] = Math.round(v); });
    return out;
  }
  function catOf(k){ return CAT_KEYS.indexOf(k) > -1 ? k : 'other'; }

  var LOCAL = {budget: 0, items: [], lang: null, subs: [], goals: {}};
  try { var raw = localStorage.getItem(LS); if (raw) { var p0 = JSON.parse(raw); if (p0 && Array.isArray(p0.items)) LOCAL = p0; } } catch (e) {}
  if (!Array.isArray(LOCAL.subs)) LOCAL.subs = [];
  LOCAL.goals = cleanGoals(LOCAL.goals);

  var lang = LOCAL.lang === 'en' || LOCAL.lang === 'el' ? LOCAL.lang : null;
  var T = STR[lang || 'el'];
  var fmt;
  function setLang(l){
    lang = l; T = STR[l];
    fmt = new Intl.NumberFormat(T.locale, {style: 'currency', currency: 'EUR'});
    document.documentElement.lang = l;
  }
  function money(c){ return fmt.format(c / 100); }
  function moneyShort(c){ return money(c).replace(/[.,]00(?!\d)/, ''); }
  function amtText(c){ return (c / 100).toFixed(2).replace('.', T.dec); }
  function monthName(ym){ return new Intl.DateTimeFormat(T.locale, {month: 'long', year: 'numeric'}).format(dateOf(ym)); }
  function monthOnly(ym){ return new Intl.DateTimeFormat(T.locale, {month: 'long'}).format(dateOf(ym)); }
  function catName(k){ return T.cats[catOf(k)]; }

  // ---------- state ----------
  var view = today().slice(0, 7);
  var selCat = 'food';
  var D = {budget: 0, month: [], recent: []};
  var openCat = null; // η κατηγορία που είναι ανοιχτή στα κουτάκια
  var pendingDel = null, pendingStop = null, editingBudget = false, editingId = null, flash = '', flashTimer = null;

  function saveLocal(){
    try { localStorage.setItem(LS, JSON.stringify(LOCAL)); } catch (e) { say(T.storageFail); }
  }
  function refresh(){
    D.budget = LOCAL.budget || 0;
    D.month = LOCAL.items.filter(function(i){ return i.ym === view; });
    D.recent = LOCAL.items.slice().sort(function(a, z){ return z.created - a.created; }).slice(0, 30);
    render();
  }

  // ---------- first launch: choose a language ----------
  function showLangPicker(){
    var guess = /^el\b/i.test(navigator.language || '') ? 'el' : 'en';
    $('root').innerHTML =
      '<section class="card langpick" aria-labelledby="lp-t">' +
        '<div class="lp-icon" aria-hidden="true">€</div>' +
        '<h1 id="lp-t">Pocketfold</h1>' +
        '<p>Διάλεξε γλώσσα<br>Choose your language</p>' +
        '<div class="lp-btns">' +
          '<button type="button" class="' + (guess === 'el' ? 'primary' : 'ghostbtn') + '" data-lang="el">Ελληνικά</button>' +
          '<button type="button" class="' + (guess === 'en' ? 'primary' : 'ghostbtn') + '" data-lang="en">English</button>' +
        '</div>' +
        '<p class="lp-note">Μπορείς να την αλλάξεις όποτε θες · You can change it any time</p>' +
      '</section>';
  }

  // ---------- main screen ----------
  // Ένα κουμπί της κάτω μπάρας: εικονίδιο (SVG path) + ετικέτα, πάει στην ενότητα «to»
  function navBtn(to, label, path){
    return '<button type="button" data-act="go" data-to="' + to + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + path + '</svg><span>' + label + '</span></button>';
  }
  function buildShell(){
    $('root').innerHTML =
      '<div class="installbar" id="installbar" hidden></div>' +
      '<header class="top"><div class="brand"><span class="logo" aria-hidden="true">€</span>Pocketfold</div><div class="topright"><div class="status" id="status" role="status"></div>' +
        '<button type="button" class="langsw" data-act="lang" aria-label="' + T.langBtnLabel + '">' + T.langBtn + '</button></div></header>' +
      '<section class="periods" aria-label="' + T.periodsAria + '">' +
        '<div class="ptile"><span>' + T.pToday + '</span><b id="p-day"></b></div>' +
        '<div class="ptile"><span>' + T.pWeek + '</span><b id="p-week"></b></div>' +
        '<div class="ptile"><span>' + T.pMonth + '</span><b id="p-month"></b></div>' +
      '</section>' +
      '<section class="card hero" id="sumcard" aria-label="' + T.monthSummary + '">' +
        '<div class="mnav"><button class="icon" id="prev" type="button" aria-label="' + T.prevMonth + '">‹</button><h1 id="mlabel"></h1><button class="icon" id="next" type="button" aria-label="' + T.nextMonth + '">›</button></div>' +
        '<div class="total"><span class="lbl">' + T.spent + '</span><span id="total" class="big"></span><span id="count" class="sub"></span></div>' +
        '<div id="cmp" class="cmp"></div>' +
        '<div id="budget" class="budget"></div>' +
        '<div id="stack" class="stack" aria-hidden="true"></div>' +
      '</section>' +
      // κουτάκια ανά κατηγορία (πριν ήταν λίστα μέσα στη σύνοψη)
      '<section aria-labelledby="catt"><div class="secthead"><h2 class="sect" id="catt">' + T.catsTitle + '</h2><button type="button" class="link" id="goalbtn" data-act="gedit" aria-expanded="false" aria-controls="goaled"></button></div><div id="goaled"></div><ul id="cats" class="cats"></ul></section>' +
      // ραβδόγραμμα: πόσα ξόδεψες κάθε μέρα αυτής της εβδομάδας
      '<section class="card weekcard" aria-labelledby="wkt"><h2 id="wkt">' + T.weekTitle + '</h2><div class="wbars" id="wbars"></div></section>' +
      '<section class="card" id="formcard">' +
        '<h2 id="ftitle"></h2>' +
        '<form id="form" novalidate>' +
          '<div id="recent" class="recent" aria-label="' + T.recentAria + '"></div>' +
          '<div class="amtrow"><label for="amt" class="sr">' + T.amountLabel + '</label><input id="amt" inputmode="decimal" placeholder="' + T.amountPh + '" autocomplete="off"><span class="eur" aria-hidden="true">€</span></div>' +
          '<div id="chips" class="chips" role="radiogroup" aria-label="' + T.catAria + '">' +
            CAT_KEYS.map(function(k){ return '<button type="button" class="chip" role="radio" data-cat="' + k + '" aria-checked="false"><i class="dot" style="background:' + CAT_COLORS[k] + '"></i>' + T.cats[k] + '</button>'; }).join('') +
          '</div>' +
          '<div class="row2"><div><label for="note">' + T.note + '</label><input id="note" placeholder="' + T.notePh + '" maxlength="80" autocomplete="off"></div>' +
          '<div><label for="date">' + T.date + '</label><input id="date" type="date"></div></div>' +
          '<label class="repeat" id="repeatRow"><input type="checkbox" id="repeat"> <span>' + T.repeat + '</span></label>' +
          '<p id="err" class="err" role="alert"></p>' +
          '<div class="formfoot"><button class="primary" id="submit" type="submit"></button><button type="button" class="link" id="cancelEdit" data-act="cancelEdit" hidden>' + T.cancel + '</button></div>' +
        '</form>' +
      '</section>' +
      '<section id="list" aria-label="' + T.listAria + '"></section>' +
      '<section class="card" id="subscard" aria-labelledby="subt"><h2 id="subt">' + T.subsTitle + '</h2><div id="subs"></div></section>' +
      '<section class="card" id="bkcard" aria-labelledby="bkt"><h2 id="bkt">' + T.backupTitle + '</h2><p class="hint" id="bkinfo"></p>' +
        '<div class="bkbtns"><button type="button" class="small" data-act="export">' + T.backupSave + '</button>' +
        '<input type="file" id="importFile" accept="application/json,.json" class="sr"><label class="ghost" for="importFile">' + T.restore + '</label></div></section>' +
      '<nav class="bnav" aria-label="' + T.navAria + '">' +
        navBtn('sumcard', T.navSum, '<path d="M3 10.5 12 3l9 7.5V21H3z"/>') +
        navBtn('list', T.navList, '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>') +
        '<button type="button" class="add" data-act="go" data-to="formcard" aria-label="' + T.navAdd + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>' +
        navBtn('subscard', T.navSubs, '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>') +
        navBtn('bkcard', T.navBackup, '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 21h14"/>') +
      '</nav>';
    $('date').value = today();
    editingId = null; editingBudget = false; pendingDel = null;
    updateInstallBar();
  }

  function showStatus(){ var s = $('status'); if (s) s.textContent = flash; }
  function say(msg){ flash = msg; showStatus(); clearTimeout(flashTimer); flashTimer = setTimeout(function(){ flash = ''; showStatus(); }, 3500); }

  function dayLabel(d){
    if (d === today()) return T.today;
    var y = new Date(); y.setDate(y.getDate() - 1);
    if (d === ymd(y)) return T.yesterday;
    return new Intl.DateTimeFormat(T.locale, {weekday: 'long', day: 'numeric', month: 'long'}).format(dateOf(d));
  }

  function recentChoices(){
    var seen = {}, out = [];
    for (var i = 0; i < D.recent.length && out.length < 4; i++) {
      var r = D.recent[i], key = r.cat + '|' + (r.note || '').toLowerCase() + '|' + r.amt;
      if (seen[key]) continue;
      seen[key] = 1; out.push(r);
    }
    return out;
  }

  function render(){
    if (!lang || !$('mlabel')) return;
    var cur = today().slice(0, 7);

    // today / this week (from Monday) / this month, always counted from today
    var td = today(), ws = new Date(); ws.setDate(ws.getDate() - (ws.getDay() + 6) % 7);
    var wk = ymd(ws), sDay = 0, sWeek = 0, sMonth = 0;
    LOCAL.items.forEach(function(i){
      if (i.date > td) return;
      if (i.date === td) sDay += i.amt;
      if (i.date >= wk) sWeek += i.amt;
      if (i.ym === cur) sMonth += i.amt;
    });
    $('p-day').textContent = money(sDay);
    $('p-week').textContent = money(sWeek);
    $('p-month').textContent = money(sMonth);
    $('mlabel').textContent = monthName(view);
    $('next').disabled = view >= cur;

    var items = D.month.slice();
    var total = items.reduce(function(s, i){ return s + i.amt; }, 0);
    $('total').textContent = money(total);
    $('count').textContent = items.length ? T.count(items.length) : T.noneMonth;

    // compared with the month before (for the current month: up to the same day)
    $('cmp').innerHTML = compareHtml(items, total, cur);

    // budget
    var b = D.budget || 0, bh;
    if (editingBudget) {
      bh = '<div class="bedit"><label for="bud" class="sr">' + T.budgetLabel + '</label><input id="bud" inputmode="decimal" placeholder="' + T.budgetPh + '" value="' + (b ? amtText(b) : '') + '"><button type="button" class="small" data-act="bsave">' + T.save + '</button><button type="button" class="link" data-act="bcancel">' + T.cancel + '</button></div>';
    } else if (b > 0) {
      var ratio = total / b, left = b - total;
      var cls = ratio > 1 ? 'over' : (ratio > 0.85 ? 'warn' : '');
      bh = '<div class="bar ' + cls + '"><span style="width:' + Math.min(100, ratio * 100).toFixed(1) + '%"></span></div>' +
        '<div class="bline"><span>' + T.budget + ' <strong>' + money(b) + '</strong></span>' +
        (left >= 0 ? '<span>' + T.left + ' <strong>' + money(left) + '</strong></span>' : '<span class="neg">' + T.over + ' <strong class="neg">' + money(-left) + '</strong></span>') +
        '</div><div><button type="button" class="link" data-act="bedit">' + T.changeBudget + '</button></div>';
    } else {
      bh = '<div><button type="button" class="link" data-act="bedit">' + T.setBudget + '</button></div>';
    }
    if (!(document.activeElement && document.activeElement.id === 'bud')) {
      $('budget').innerHTML = bh;
      if (editingBudget) $('bud').focus();
    }

    // categories
    var by = {};
    items.forEach(function(i){ by[i.cat] = (by[i.cat] || 0) + i.amt; });
    // όσες έχουν στόχο φαίνονται και με μηδέν έξοδα
    var goals = LOCAL.goals;
    var rows = CAT_KEYS.filter(function(k){ return by[k] || goals[k]; }).sort(function(a, z){ return (by[z] || 0) - (by[a] || 0); });
    $('goalbtn').textContent = Object.keys(goals).length ? T.goalsChange : T.goalsSet;
    $('stack').innerHTML = rows.filter(function(k){ return by[k]; }).map(function(k){ return '<span style="flex:' + by[k] + ';background:' + CAT_COLORS[k] + '"></span>'; }).join('');
    // τα έξοδα της ανοιχτής κατηγορίας μπαίνουν κάτω από τη σειρά (2 κουτάκια) που πατήθηκε
    var openAt = rows.indexOf(openCat);
    var panelAfter = openAt < 0 ? -1 : Math.min(openAt | 1, rows.length - 1);
    $('cats').innerHTML = rows.map(function(k, n){
      var open = n === openAt, sum = by[k] || 0, share = (total ? Math.round(sum * 100 / total) : 0) + '%', g = goals[k];
      return '<li><button type="button" class="ctile" data-act="cat" data-key="' + k + '" aria-expanded="' + open + '">' +
        '<span class="cn"><i style="background:' + CAT_COLORS[k] + '"></i>' + T.cats[k] + (g ? '<small>' + share + '</small>' : '') + '</span><b>' + money(sum) + '</b>' + (g ? goalHtml(sum, g) : '<em>' + share + '</em>') +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button></li>' +
        (n === panelAfter ? catPanel(openCat, items, openAt % 2) : '');
    }).join('');

    // this week by day (Mon–Sun) — today is the orange bar
    var wd = [], wmax = 0;
    for (var n = 0; n < 7; n++) { var dd = new Date(ws); dd.setDate(ws.getDate() + n); wd.push({d: ymd(dd), v: 0}); }
    LOCAL.items.forEach(function(i){ wd.forEach(function(x){ if (x.d === i.date) x.v += i.amt; }); });
    wd.forEach(function(x){ if (x.v > wmax) wmax = x.v; });
    var wdName = new Intl.DateTimeFormat(T.locale, {weekday: 'short'});
    $('wbars').innerHTML = wd.map(function(x){
      var isToday = x.d === td, h = wmax ? Math.max(6, Math.round(x.v / wmax * 90)) : 6;
      return '<div class="' + (isToday ? 'now' : '') + '"><em>' + (x.v ? money(x.v) : '') + '</em><i style="height:' + h + 'px"></i><small>' + wdName.format(dateOf(x.d)) + '</small></div>';
    }).join('');

    // quick picks
    $('recent').innerHTML = editingId ? '' : recentChoices().map(function(r, idx){
      return '<button type="button" class="rchip" data-act="recent" data-idx="' + idx + '"><i class="dot" style="background:' + CAT_COLORS[catOf(r.cat)] + '"></i>' + esc(r.note || catName(r.cat)) + ' <b>' + money(r.amt) + '</b></button>';
    }).join('');

    // list
    var days = {};
    items.forEach(function(i){ (days[i.date] = days[i.date] || []).push(i); });
    var keys = Object.keys(days).sort().reverse();
    if (!keys.length) {
      $('list').innerHTML = '<p class="none">' + (view === cur ? T.firstHint(monthOnly(view)) : T.noneFor(monthName(view))) + '</p>';
    } else {
      $('list').innerHTML = keys.map(function(d){
        var arr = days[d].sort(function(a, z){ return (z.created || 0) - (a.created || 0); });
        var sum = arr.reduce(function(s, i){ return s + i.amt; }, 0);
        return '<div class="dayh"><span>' + dayLabel(d) + '</span><span>' + money(sum) + '</span></div><div class="rows">' +
          arr.map(function(i){
            var k = catOf(i.cat), sure = pendingDel === i.id;
            return '<div class="item' + (editingId === i.id ? ' editing' : '') + '"><i class="dot" style="background:' + CAT_COLORS[k] + '"></i>' +
              '<button type="button" class="t" data-act="edit" data-id="' + esc(i.id) + '" aria-label="' + T.edit + ': ' + T.cats[k] + ' ' + money(i.amt) + '"><span>' + T.cats[k] + (i.sub ? ' <em class="tag">↻ ' + T.subTag + '</em>' : '') + '</span>' + (i.note ? '<small>' + esc(i.note) + '</small>' : '') + '</button>' +
              '<span class="amount">' + money(i.amt) + '</span>' +
              '<button type="button" class="del' + (sure ? ' sure' : '') + '" data-act="del" data-id="' + esc(i.id) + '" aria-label="' + (sure ? T.confirmDel : T.del) + ' ' + T.cats[k] + ' ' + money(i.amt) + '">' + (sure ? T.sure : T.del) + '</button></div>';
          }).join('') + '</div>';
      }).join('') + '<div class="tools"><button type="button" class="link" data-act="csv">' + T.csv + '</button></div>';
    }

    $('ftitle').textContent = editingId ? T.editExp : T.newExp;
    $('submit').textContent = editingId ? T.saveChanges : T.add;
    $('cancelEdit').hidden = !editingId;
    Array.prototype.forEach.call($('chips').children, function(btn){
      btn.setAttribute('aria-checked', btn.getAttribute('data-cat') === selCat ? 'true' : 'false');
    });
    $('repeatRow').hidden = !!editingId;
    renderSubs();
    renderBackup();
    showStatus();
  }

  // Πρόοδος προς τον στόχο μέσα στο κουτάκι: κίτρινο πάνω από 85%, κόκκινο όταν ξεπεραστεί
  function goalHtml(sum, g){
    var left = g - sum, cls = left < 0 ? 'over' : sum / g > 0.85 ? 'warn' : '';
    return '<em>' + T.goalOf + ' ' + moneyShort(g) + '</em>' +
      '<span class="bar ' + cls + '"><span style="width:' + Math.min(100, sum / g * 100).toFixed(1) + '%"></span></span>' +
      '<span class="gleft ' + cls + '">' + (left < 0 ? T.goalOver : T.left) + ' ' + money(Math.abs(left)) + '</span>';
  }

  // Η φόρμα των στόχων μένει έξω από το render(), για να μη χάνονται όσα γράφεις
  function openGoals(){
    var cur = today().slice(0, 7), by = {};
    LOCAL.items.forEach(function(i){ if (i.ym === cur) by[catOf(i.cat)] = (by[catOf(i.cat)] || 0) + i.amt; });
    $('goaled').innerHTML = '<form id="goalform" class="card goalform" novalidate><h2>' + T.goalsTitle + '</h2><p class="hint">' + T.goalsHint + '</p>' +
      CAT_KEYS.map(function(k){
        var g = LOCAL.goals[k];
        return '<div class="grow"><label for="g-' + k + '"><span><i class="dot" style="background:' + CAT_COLORS[k] + '"></i>' + T.cats[k] + '</span><small>' + T.goalsSpent(money(by[k] || 0)) + '</small></label>' +
          '<input id="g-' + k + '" data-goal="' + k + '" inputmode="decimal" autocomplete="off" placeholder="–" value="' + (g ? amtText(g).replace(/[.,]00$/, '') : '') + '"><span aria-hidden="true">€</span></div>';
      }).join('') +
      '<p class="gsum" id="gsum"></p><p id="gerr" class="err" role="alert"></p>' +
      '<div class="formfoot"><button class="primary" type="submit">' + T.save + '</button><button type="button" class="link" data-act="gcancel">' + T.cancel + '</button></div></form>';
    $('goalbtn').setAttribute('aria-expanded', 'true');
    goalSum();
  }
  function closeGoals(){ $('goaled').innerHTML = ''; $('goalbtn').setAttribute('aria-expanded', 'false'); }
  function goalInputs(){ return Array.prototype.slice.call(document.querySelectorAll('[data-goal]')); }
  function goalSum(){
    var sum = goalInputs().reduce(function(s, el){ return s + (parseAmount(el.value) || 0); }, 0);
    $('gsum').innerHTML = T.goalsSum(moneyShort(sum), LOCAL.budget ? moneyShort(LOCAL.budget) : '');
  }
  function saveGoals(){
    var out = {}, bad = null;
    goalInputs().forEach(function(el){
      var c = el.value.trim() ? parseAmount(el.value) : 0, wrong = isNaN(c) || c > 100000000;
      el.setAttribute('aria-invalid', wrong ? 'true' : 'false');
      if (wrong) bad = bad || el; else out[el.getAttribute('data-goal')] = c;
    });
    if (bad) { $('gerr').textContent = T.errAmount; bad.focus(); return; }
    LOCAL.goals = cleanGoals(out);
    if (document.activeElement) document.activeElement.blur();
    saveLocal(); closeGoals(); refresh(); say(T.goalsSaved);
    $('catt').scrollIntoView({block: 'center'});
  }

  // Η λίστα με τα έξοδα μιας κατηγορίας για τον μήνα που βλέπεις, από το πιο πρόσφατο
  function catPanel(k, items, col){
    var arr = items.filter(function(i){ return i.cat === k; }).sort(function(a, z){
      return a.date < z.date ? 1 : a.date > z.date ? -1 : (z.created || 0) - (a.created || 0);
    });
    var day = new Intl.DateTimeFormat(T.locale, {weekday: 'short', day: 'numeric', month: 'short'});
    return '<li class="cpanel ' + (col ? 'right' : 'left') + '" id="cpanel"><div class="cph"><span>' + T.cats[k] + ' · ' + monthName(view) + '</span><span>' + T.count(arr.length) + '</span></div>' +
      arr.map(function(i){
        return '<button type="button" class="crow" data-act="edit" data-id="' + esc(i.id) + '"><span class="cwhat">' + esc(i.note || T.cats[k]) + (i.sub ? ' <em class="tag">↻ ' + T.subTag + '</em>' : '') +
          '<small>' + day.format(dateOf(i.date)) + '</small></span><strong>' + money(i.amt) + '</strong></button>';
      }).join('') + '</li>';
  }
  // Κατεβάζει την οθόνη όσο χρειάζεται για να φανεί η λίστα, χωρίς να χαθεί το κουτάκι που πατήθηκε
  function revealPanel(tile){
    var p = $('cpanel');
    if (!p) return;
    var need = p.getBoundingClientRect().bottom - (window.innerHeight - 120);
    var room = tile.getBoundingClientRect().top - 70;
    var by = Math.min(need, room);
    if (by > 0) window.scrollBy({top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
  }

  function prevYm(ym){ var d = dateOf(ym); d.setMonth(d.getMonth() - 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function compareHtml(items, total, cur){
    var pm = prevYm(view), soFar = view === cur, dayNow = Number(today().slice(8, 10));
    var prev = LOCAL.items.filter(function(i){ return i.ym === pm && (!soFar || Number(i.date.slice(8, 10)) <= dayNow); });
    if (!prev.length || !items.length) return '';
    var ptot = prev.reduce(function(s, i){ return s + i.amt; }, 0), diff = total - ptot;
    var a = {}, z = {};
    items.forEach(function(i){ a[catOf(i.cat)] = (a[catOf(i.cat)] || 0) + i.amt; });
    prev.forEach(function(i){ z[catOf(i.cat)] = (z[catOf(i.cat)] || 0) + i.amt; });
    var big = null, bigD = 0;
    CAT_KEYS.forEach(function(k){ var d = (a[k] || 0) - (z[k] || 0); if (Math.abs(d) > Math.abs(bigD)) { bigD = d; big = k; } });
    function signed(c){ return (c > 0 ? '+' : c < 0 ? '−' : '') + money(Math.abs(c)); }
    return '<div class="bline"><span>' + (soFar ? T.cmpSoFar : T.cmpPrev) + ' <strong>' + money(ptot) + '</strong></span>' +
      '<span class="' + (diff > 0 ? 'neg' : 'pos') + '"><strong>' + signed(diff) + '</strong></span></div>' +
      (big && bigD ? '<div class="bline"><span>' + T.cmpBig + ': ' + T.cats[big] + '</span><span class="' + (bigD > 0 ? 'neg' : 'pos') + '"><strong>' + signed(bigD) + '</strong></span></div>' : '');
  }

  function renderSubs(){
    var el = $('subs');
    if (!el) return;
    if (!LOCAL.subs.length) { el.innerHTML = '<p class="hint">' + T.subsNone + '</p>'; return; }
    var tot = LOCAL.subs.reduce(function(s, x){ return s + x.amt; }, 0);
    el.innerHTML = '<p class="hint">' + T.subsHint + '</p><div class="rows">' + LOCAL.subs.map(function(x){
      var k = catOf(x.cat), sure = pendingStop === x.id;
      return '<div class="item"><i class="dot" style="background:' + CAT_COLORS[k] + '"></i>' +
        '<div class="t"><span>' + esc(x.note || T.cats[k]) + '</span><small>' + T.subEvery(x.day) + '</small></div>' +
        '<span class="amount">' + money(x.amt) + '</span>' +
        '<button type="button" class="del' + (sure ? ' sure' : '') + '" data-act="stop" data-id="' + esc(x.id) + '">' + (sure ? T.stopSure : T.stop) + '</button></div>';
    }).join('') + '</div><p class="sub subtot">' + T.subsTotal(money(tot)) + '</p>';
  }

  // Adds every month that is due for each subscription, once. Each entry has a fixed id
  // (subscription + month), so it can never be added twice, even after a restore.
  function daysIn(ym){ var p = ym.split('-').map(Number); return new Date(p[0], p[1], 0).getDate(); }
  function nextYm(ym){ var d = dateOf(ym); d.setMonth(d.getMonth() + 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function postSubs(){
    var td = today(), cur = td.slice(0, 7), n = 0, have = {};
    LOCAL.items.forEach(function(i){ have[i.id] = 1; });
    LOCAL.subs.forEach(function(x){
      for (var guard = 0; guard < 60; guard++) {
        var m = nextYm(x.last), day = Math.min(x.day, daysIn(m)), d = m + '-' + pad(day);
        if (m > cur || d > td) break;
        var id = 'r' + x.id + '-' + m;
        if (!have[id]) {
          LOCAL.items.push({id: id, amt: x.amt, cat: catOf(x.cat), note: x.note, date: d, ym: m, created: Date.now(), sub: x.id});
          have[id] = 1; n++;
        }
        x.last = m;
      }
    });
    if (n) { saveLocal(); say(T.autoPosted(n)); }
    return n;
  }

  function renderBackup(){
    var el = $('bkinfo');
    if (!el) return;
    var n = LOCAL.items.length, lb = LOCAL.lastBackup;
    var old = !lb || (Date.now() - lb) > 7 * 864e5;
    el.textContent = lb ? T.lastBackup(new Intl.DateTimeFormat(T.locale, {day: 'numeric', month: 'numeric', year: 'numeric'}).format(new Date(lb))) + (old && n ? T.backupOld : '') : T.backupNever;
    el.classList.toggle('nudge', !!(old && n));
  }

  // Accepts 3,50 · 3.50 · 1.234,50 · 1,234.50 — the last separator is the decimal one.
  function parseAmount(raw){
    var s = String(raw).trim().replace(/\s|€/g, '');
    var lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (lc > -1) s = s.replace(',', '.');
    if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    return Math.round(parseFloat(s) * 100);
  }

  // ---------- operations ----------
  function findItem(id){
    for (var i = 0; i < LOCAL.items.length; i++) if (LOCAL.items[i].id === id) return LOCAL.items[i];
    return null;
  }
  function resetForm(){
    editingId = null;
    $('amt').value = ''; $('note').value = ''; $('date').value = today(); $('err').textContent = ''; $('repeat').checked = false;
  }

  function onSubmit(){
    var err = $('err');
    var amt = parseAmount($('amt').value);
    if (!amt || isNaN(amt) || amt <= 0) { err.textContent = T.errAmount; $('amt').focus(); return; }
    if (amt > 100000000) { err.textContent = T.errBig; return; }
    var d = $('date').value || today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) d = today();
    var id = editingId, old = id ? findItem(id) : null;
    var data = {amt: amt, cat: selCat, note: $('note').value.trim().slice(0, 80), date: d, ym: d.slice(0, 7), created: old ? old.created : Date.now()};
    if (old && old.sub) data.sub = old.sub;
    if (old) LOCAL.items = LOCAL.items.map(function(i){ return i.id === id ? Object.assign({id: id}, data) : i; });
    var asSub = !old && $('repeat').checked;
    if (!old) {
      var nid = 'l' + Date.now();
      if (asSub) {
        var sid = 's' + Date.now();
        LOCAL.subs.push({id: sid, amt: amt, cat: selCat, note: data.note, day: Number(d.slice(8, 10)), last: data.ym, created: Date.now()});
        nid = 'r' + sid + '-' + data.ym; data.sub = sid;
      }
      LOCAL.items.push(Object.assign({id: nid}, data));
    }
    saveLocal();
    if (asSub) postSubs();
    say(id ? T.saved : asSub ? T.subAdded(money(amt)) : T.added(money(amt)));
    resetForm();
    view = data.ym;
    refresh();
    if (!id) $('amt').focus();
  }

  function onClick(t){
    if (t.hasAttribute('data-lang')) {
      LOCAL.lang = t.getAttribute('data-lang'); saveLocal();
      setLang(LOCAL.lang); buildShell(); refresh(); return;
    }
    if (t.id === 'prev' || t.id === 'next') {
      var dt = dateOf(view); dt.setMonth(dt.getMonth() + (t.id === 'prev' ? -1 : 1));
      view = dt.getFullYear() + '-' + pad(dt.getMonth() + 1);
      pendingDel = null; refresh(); return;
    }
    if (t.hasAttribute('data-cat')) { selCat = t.getAttribute('data-cat'); render(); return; }
    var act = t.getAttribute('data-act');
    if (act === 'go') {
      var to = t.getAttribute('data-to'), el = $(to);
      if (el) el.scrollIntoView({behavior: 'smooth', block: 'start'});
      if (to === 'formcard') setTimeout(function(){ $('amt').focus({preventScroll: true}); }, 350);
      return;
    }
    if (act === 'cat') {
      var key = t.getAttribute('data-key');
      openCat = openCat === key ? null : key;
      render();
      var tile = document.querySelector('.ctile[data-key="' + key + '"]');
      if (tile) { tile.focus({preventScroll: true}); if (openCat) revealPanel(tile); }
      return;
    }
    if (act === 'lang') {
      LOCAL.lang = lang === 'el' ? 'en' : 'el'; saveLocal();
      setLang(LOCAL.lang); buildShell(); refresh();
    } else if (act === 'del') {
      var id = t.getAttribute('data-id');
      if (pendingDel === id) {
        pendingDel = null;
        if (editingId === id) resetForm();
        LOCAL.items = LOCAL.items.filter(function(i){ return i.id !== id; });
        saveLocal(); say(T.deleted); refresh();
      } else { pendingDel = id; render(); }
    } else if (act === 'stop') {
      var sid2 = t.getAttribute('data-id');
      if (pendingStop === sid2) {
        pendingStop = null;
        LOCAL.subs = LOCAL.subs.filter(function(x){ return x.id !== sid2; });
        saveLocal(); say(T.subStopped); refresh();
      } else { pendingStop = sid2; render(); }
    } else if (act === 'edit') {
      var it = findItem(t.getAttribute('data-id'));
      if (!it) return;
      editingId = it.id; pendingDel = null;
      $('amt').value = amtText(it.amt); selCat = catOf(it.cat); $('note').value = it.note; $('date').value = it.date; $('err').textContent = '';
      render();
      $('formcard').scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'});
      $('amt').focus({preventScroll: true});
    } else if (act === 'cancelEdit') {
      resetForm(); render();
    } else if (act === 'recent') {
      var r = recentChoices()[Number(t.getAttribute('data-idx'))];
      if (!r) return;
      $('amt').value = amtText(r.amt); selCat = catOf(r.cat); $('note').value = r.note; $('date').value = today();
      render(); $('submit').focus();
    } else if (act === 'csv') {
      var lines = [T.csvHead];
      D.month.slice().sort(function(a, z){ return a.date < z.date ? -1 : a.date > z.date ? 1 : a.created - z.created; }).forEach(function(i){
        lines.push([i.date, catName(i.cat), '"' + i.note.replace(/"/g, '""') + '"', amtText(i.amt)].join(';'));
      });
      downloadFile('pocketfold-' + view + '.csv', '﻿' + lines.join('\r\n'), 'text/csv;charset=utf-8');
    } else if (act === 'export') { exportBackup(); }
    else if (act === 'install') { doInstall(); }
    else if (act === 'gedit') { if ($('goalform')) closeGoals(); else openGoals(); }
    else if (act === 'gcancel') { closeGoals(); }
    else if (act === 'bedit') { editingBudget = true; render(); }
    else if (act === 'bcancel') { editingBudget = false; render(); }
    else if (act === 'bsave') {
      var v = $('bud').value.trim();
      var c = v ? parseAmount(v) : 0;
      if (isNaN(c) || c < 0) { $('bud').setAttribute('aria-invalid', 'true'); $('bud').focus(); return; }
      editingBudget = false;
      if (document.activeElement) document.activeElement.blur();
      LOCAL.budget = c; saveLocal(); refresh();
    }
  }

  // ---------- files: backup, restore, CSV ----------
  function downloadFile(name, text, type){
    var blob = new Blob([text], {type: type});
    var file = null;
    try { file = new File([blob], name, {type: type}); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({files: [file]}) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
      return navigator.share({files: [file], title: name}).then(function(){ return true; }, function(e){
        if (e && e.name === 'AbortError') return false;
        plainDownload(blob, name); return true;
      });
    }
    plainDownload(blob, name);
    return Promise.resolve(true);
  }
  function plainDownload(blob, name){
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(url); a.remove(); }, 2000);
  }

  function exportBackup(){
    var data = {app: 'pocketfold', version: 1, exported: new Date().toISOString(), budget: LOCAL.budget || 0, goals: LOCAL.goals, items: LOCAL.items, subs: LOCAL.subs};
    downloadFile('pocketfold-backup-' + today() + '.json', JSON.stringify(data), 'application/json').then(function(done){
      if (!done) return;
      LOCAL.lastBackup = Date.now(); saveLocal(); renderBackup();
      say(T.backupDone);
    });
  }

  function importBackup(f){
    f.text().then(function(txt){
      var p = JSON.parse(txt);
      if (!p || (p.app !== 'pocketfold' && p.app !== 'ta-exoda-mou') || !Array.isArray(p.items)) throw new Error('bad');
      var have = {};
      LOCAL.items.forEach(function(i){ have[i.id] = 1; });
      var added = 0;
      p.items.forEach(function(i){
        if (!i || have[i.id] || typeof i.amt !== 'number' || i.amt <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(i.date || '')) return;
        var ni = {id: String(i.id), amt: Math.round(i.amt), cat: catOf(i.cat), note: String(i.note || '').slice(0, 80), date: i.date, ym: i.date.slice(0, 7), created: Number(i.created) || 0};
        if (i.sub) ni.sub = String(i.sub);
        LOCAL.items.push(ni);
        have[i.id] = 1; added++;
      });
      if (!LOCAL.budget && p.budget > 0) LOCAL.budget = Math.round(p.budget);
      if (!Object.keys(LOCAL.goals).length) LOCAL.goals = cleanGoals(p.goals);
      (Array.isArray(p.subs) ? p.subs : []).forEach(function(x){
        if (!x || !x.id || typeof x.amt !== 'number' || x.amt <= 0 || !/^\d{4}-\d{2}$/.test(x.last || '')) return;
        var mine = LOCAL.subs.filter(function(y){ return y.id === String(x.id); })[0];
        if (mine) { if (x.last > mine.last) mine.last = x.last; return; }
        LOCAL.subs.push({id: String(x.id), amt: Math.round(x.amt), cat: catOf(x.cat), note: String(x.note || '').slice(0, 80), day: Math.min(31, Math.max(1, Number(x.day) || 1)), last: x.last, created: Number(x.created) || 0});
      });
      saveLocal(); added += postSubs(); refresh();
      say(added ? T.restored(added) : T.restoredNone);
    }).catch(function(){ say(T.badFile); });
  }

  // ---------- install ----------
  var installEvt = null;
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  function updateInstallBar(){
    var b = $('installbar');
    if (!b) return;
    if (installEvt) { b.innerHTML = '<span>' + T.installText + '</span><button type="button" class="small" data-act="install">' + T.install + '</button>'; b.hidden = false; }
    else if (!standalone && /iPhone|iPad/i.test(navigator.userAgent)) { b.innerHTML = '<span>' + T.iosInstall + '</span>'; b.hidden = false; }
    else b.hidden = true;
  }
  window.addEventListener('beforeinstallprompt', function(e){ e.preventDefault(); installEvt = e; updateInstallBar(); });
  window.addEventListener('appinstalled', function(){ installEvt = null; standalone = true; updateInstallBar(); });
  function doInstall(){
    if (!installEvt) return;
    installEvt.prompt();
    installEvt.userChoice.then(function(){ installEvt = null; updateInstallBar(); });
  }

  // ---------- events (delegated, so they survive a language switch) ----------
  var root = $('root');
  root.addEventListener('click', function(ev){ var t = ev.target.closest('button'); if (t) onClick(t); });
  root.addEventListener('submit', function(ev){ ev.preventDefault(); if (ev.target.id === 'form') onSubmit(); else if (ev.target.id === 'goalform') saveGoals(); });
  root.addEventListener('input', function(ev){ if (ev.target.hasAttribute('data-goal')) goalSum(); });
  root.addEventListener('change', function(ev){
    if (ev.target.id !== 'importFile') return;
    var f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (f) importBackup(f);
  });
  root.addEventListener('keydown', function(ev){
    if (ev.key === 'Enter' && ev.target.id === 'bud') { ev.preventDefault(); var b = document.querySelector('[data-act="bsave"]'); if (b) b.click(); }
  });

  // ---------- start ----------
  if (lang) { setLang(lang); buildShell(); postSubs(); refresh(); }
  else showLangPicker();
  document.addEventListener('visibilitychange', function(){
    if (document.visibilityState === 'visible' && lang && $('mlabel') && postSubs()) refresh();
  });
  if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function(){}); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function(){ navigator.serviceWorker.register('./sw.js').catch(function(){}); });
  }
})();
