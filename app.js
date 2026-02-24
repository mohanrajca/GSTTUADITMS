/**
 * GST Invoice Pro v3.0 - Main Application Script
 */

const INDIAN_STATES = [
  {code:'01',name:'Jammu & Kashmir'},{code:'02',name:'Himachal Pradesh'},{code:'03',name:'Punjab'},
  {code:'04',name:'Chandigarh'},{code:'05',name:'Uttarakhand'},{code:'06',name:'Haryana'},
  {code:'07',name:'Delhi'},{code:'08',name:'Rajasthan'},{code:'09',name:'Uttar Pradesh'},
  {code:'10',name:'Bihar'},{code:'11',name:'Sikkim'},{code:'18',name:'Assam'},
  {code:'19',name:'West Bengal'},{code:'20',name:'Jharkhand'},{code:'21',name:'Odisha'},
  {code:'22',name:'Chattisgarh'},{code:'23',name:'Madhya Pradesh'},{code:'24',name:'Gujarat'},
  {code:'27',name:'Maharashtra'},{code:'29',name:'Karnataka'},{code:'30',name:'Goa'},
  {code:'32',name:'Kerala'},{code:'33',name:'Tamil Nadu'},{code:'34',name:'Puducherry'},
  {code:'36',name:'Telangana'},{code:'37',name:'Andhra Pradesh'},{code:'38',name:'Ladakh'}
];

const STORAGE = {
  users:'gst_users', currentUser:'gst_current_user', settings:'gst_settings',
  invoices:'gst_invoices', expenses:'gst_expenses', receipts:'gst_receipts',
  payments:'gst_payments', customers:'gst_customers', products:'gst_products',
  gstClients:'gst_clients', returnStatus:'gst_return_status',
  salesData:'gst_sales_data', purchaseData:'gst_purchase_data',
  creditLedger:'gst_credit_ledger', cashLedger:'gst_cash_ledger', itcSetoff:'gst_itc_setoff'
};

let currentInvoiceItems = [];
let salesUploadRows = [];
let purchUploadRows = [];
let clUploadRows = [];
let cashUploadRows = [];
let currentPreviewInvoiceId = null;

// ===== STORAGE =====
const get = (k, d=null) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
const set = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const uid = () => '_' + Date.now() + '_' + Math.random().toString(36).substr(2,6);

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
  initDefaultData();
  populateStateDropdowns();
  const user = get(STORAGE.currentUser);
  if (user) showApp(user);
  else document.getElementById('loginPage').style.display = 'flex';
  document.querySelectorAll('.nav-item[data-page]').forEach(item => {
    item.addEventListener('click', () => showPage(item.dataset.page));
  });
});

function initDefaultData() {
  let users = get(STORAGE.users, []);
  if (!users.length) {
    users = [{id:'u1',name:'Administrator',username:'admin',passwordHash:hashPwd('admin123'),role:'Admin',permissions:null,email:'',status:'Active',createdAt:new Date().toISOString()}];
    set(STORAGE.users, users);
  }
  // Migrate: ensure all users have a permissions object
  let migrated = false;
  users.forEach(u => {
    if (!u.permissions && u.role === 'Admin') {
      // Admin users don't strictly need permissions object since hasPermission checks role first
      // but we add it for consistency
      migrated = true;
    }
  });
  if (!get(STORAGE.settings)) {
    set(STORAGE.settings, {businessName:'Your Business Name',businessGstin:'',businessState:'Tamil Nadu',
      businessStateCode:'33',businessAddress:'',businessPhone:'',businessEmail:'',
      bankName:'',bankAcc:'',bankIfsc:'',invPrefix:'INV-',nextInvoiceNo:1,terms:'30 days net'});
  }
}

function hashPwd(pwd) {
  let h = 0;
  for (let i = 0; i < pwd.length; i++) { h = ((h << 5) - h) + pwd.charCodeAt(i); h |= 0; }
  return 'h' + Math.abs(h).toString(16);
}

function populateStateDropdowns() {
  const opts = '<option value="">-- Select State --</option>' + INDIAN_STATES.map(s =>
    `<option value="${s.name}" data-code="${s.code}">${s.name}</option>`).join('');
  ['invCustState','custState'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = opts;
  });
}

// ===== AUTH =====
function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;
  const users = get(STORAGE.users, []);
  const user = users.find(u => u.username === username && u.passwordHash === hashPwd(password) && u.status === 'Active');
  if (user) { set(STORAGE.currentUser, user); showApp(user); }
  else showToast('Invalid credentials', 'error');
}

function showApp(user) {
  document.getElementById('loginPage').style.display = 'none';
  document.getElementById('appWrapper').classList.remove('hidden');
  document.getElementById('userDisplayName').textContent = user.name;
  document.getElementById('userDisplayRole').textContent = user.role;
  document.getElementById('userAvatar').textContent = user.name.charAt(0).toUpperCase();

  // ===== Granular Permission-based Sidebar & Page Visibility =====
  const isAdmin = user.role === 'Admin';

  // User Management - ALWAYS Admin only
  document.querySelectorAll('.nav-item[data-page="users"], #page-users').forEach(el => {
    el.classList.toggle('hidden', !isAdmin);
  });

  // Map sidebar nav items and pages to permission keys
  const permMap = {
    invoices:  'perm_invoices_view',
    expenses:  'perm_expenses_view',
    receipts:  'perm_receipts_view',
    payments:  'perm_payments_view',
    customers: 'perm_masters_customers',
    products:  'perm_masters_products',
    reports:   'perm_other_reports',
    settings:  'perm_other_settings'
  };

  Object.entries(permMap).forEach(([pageId, permKey]) => {
    const allowed = isAdmin || hasPermission(user, permKey);
    // Toggle sidebar nav item
    const navItem = document.querySelector(`.nav-item[data-page="${pageId}"]`);
    if (navItem) navItem.classList.toggle('hidden', !allowed);
    // Toggle page div
    const pageDiv = document.getElementById('page-' + pageId);
    if (pageDiv) pageDiv.classList.toggle('hidden', !allowed);
  });

  // Accounts group label - show if user has any of receipts/payments/expenses
  const hasAnyAccounts = isAdmin ||
    hasPermission(user, 'perm_receipts_view') ||
    hasPermission(user, 'perm_payments_view') ||
    hasPermission(user, 'perm_expenses_view');
  document.querySelectorAll('.accounts-group-label').forEach(el => {
    el.classList.toggle('hidden', !hasAnyAccounts);
  });

  // Pages that are always accessible (dashboard, gstClients, returnStatus, salesUpload, purchaseUpload, creditLedger, cashLedger, itcSetoff)
  // remain visible for all users - no toggling needed

  loadSettings();
  populateAllClientDropdowns();
  showPage('dashboard');

  // Auto-sync from Google Sheets on login (non-blocking)
  const settings = get(STORAGE.settings,{});
  if (settings.apiUrl && settings.sheetId) {
    syncFromSheets();
  }
}

function handleLogout() {
  set(STORAGE.currentUser, null);
  document.getElementById('appWrapper').classList.add('hidden');
  document.getElementById('loginPage').style.display = 'flex';
  document.getElementById('loginUsername').value = '';
  document.getElementById('loginPassword').value = '';
}

// ===== NAVIGATION =====
const PAGE_TITLES = {
  dashboard:['Dashboard','Overview & Analytics'],
  invoices:['Invoices','Manage Tax Invoices'],
  customers:['Customers','Customer Master'],
  products:['Products & Services','Item Master'],
  gstClients:['GST Clients','Client Master Management'],
  returnStatus:['Return Status','GSTR Filing Tracker'],
  salesUpload:['Sales Upload','Upload & Manage Sales Data'],
  purchaseUpload:['Purchase Upload','Upload & Manage Purchase Data'],
  creditLedger:['Credit Ledger','Electronic Credit Ledger (ITC)'],
  cashLedger:['Cash Ledger','GST Cash Ledger'],
  itcSetoff:['ITC Set-off','Tax Payment & ITC Utilisation'],
  receipts:['Receipts','Customer Receipts'],
  payments:['Payments','Vendor Payments'],
  expenses:['Expenses','Business Expenses'],
  reports:['Reports','GST Reports from Google Sheets'],
  settings:['Settings','System Configuration'],
  users:['Users','User Management']
};

function showPage(pageId) {
  // Enforce granular permission-based access
  const currentUser = get(STORAGE.currentUser);
  if (currentUser && currentUser.role !== 'Admin') {
    // User Management always Admin-only
    if (pageId === 'users') {
      showToast('Access restricted. Admin only.', 'error');
      return;
    }
    // Check granular permissions for permission-gated pages
    const permKey = PAGE_PERM_MAP[pageId];
    if (permKey && !hasPermission(currentUser, permKey)) {
      showToast('You do not have permission to access this page.', 'error');
      return;
    }
  }
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const page = document.getElementById('page-' + pageId);
  if (page) page.classList.add('active');
  const nav = document.querySelector(`.nav-item[data-page="${pageId}"]`);
  if (nav) nav.classList.add('active');
  if (PAGE_TITLES[pageId]) {
    document.getElementById('pageTitle').textContent = PAGE_TITLES[pageId][0];
    document.getElementById('pageSubtitle').textContent = PAGE_TITLES[pageId][1];
  }
  const loaders = {
    dashboard: refreshDashboard,
    invoices: renderInvoices,
    gstClients: renderGstClients,
    returnStatus: () => { populateRsClientFilter(); renderReturnStatus(); },
    customers: renderCustomers,
    products: renderProducts,
    expenses: renderExpenses,
    receipts: renderReceipts,
    payments: renderPayments,
    users: renderUsers,
    settings: loadSettings,
    reports: populateReportFilter
  };
  if (loaders[pageId]) loaders[pageId]();
}

function openModal(id) { document.getElementById(id).classList.add('active'); }
function closeModal(id) { document.getElementById(id).classList.remove('active'); }
function showLoader() { document.getElementById('loaderOverlay').classList.add('active'); }
function hideLoader() { document.getElementById('loaderOverlay').classList.remove('active'); }

function showToast(msg, type='success') {
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  const icon = type==='success'?'check-circle':type==='error'?'times-circle':'exclamation-circle';
  t.innerHTML = `<i class="fas fa-${icon}"></i> ${msg}`;
  document.getElementById('toastContainer').appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

function switchTab(btn, contentId) {
  const parent = btn.closest('.card-body') || btn.closest('.modal-body') || btn.closest('.page');
  if (!parent) return;
  parent.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  parent.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
  btn.classList.add('active');
  const el = document.getElementById(contentId);
  if (el) el.classList.add('active');
}

// ===== FORMAT =====
const fmtCur = n => '₹' + parseFloat(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtNum = n => parseFloat(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const fmtDate = d => d ? new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}) : '-';

// ===== SETTINGS =====
function loadSettings() {
  const s = get(STORAGE.settings, {});
  const map = {
    settingsApiUrl:'apiUrl', settingsSheetId:'sheetId',
    settingsBizName:'businessName', settingsBizGstin:'businessGstin',
    settingsBizState:'businessState', settingsBizStateCode:'businessStateCode',
    settingsBizAddress:'businessAddress', settingsBizPhone:'businessPhone',
    settingsBizEmail:'businessEmail', settingsBizPan:'businessPan',
    settingsBankName:'bankName', settingsBankAcc:'bankAcc', settingsBankIfsc:'bankIfsc',
    settingsInvPrefix:'invPrefix', settingsNextInvNo:'nextInvoiceNo', settingsTerms:'terms'
  };
  Object.entries(map).forEach(([elId,key]) => {
    const el = document.getElementById(elId);
    if (el && s[key] !== undefined) el.value = s[key];
  });
}

function saveSettings() {
  const s = get(STORAGE.settings, {});
  const updates = {
    apiUrl:document.getElementById('settingsApiUrl').value,
    sheetId:document.getElementById('settingsSheetId').value,
    businessName:document.getElementById('settingsBizName').value,
    businessGstin:document.getElementById('settingsBizGstin').value.toUpperCase(),
    businessState:document.getElementById('settingsBizState').value,
    businessStateCode:document.getElementById('settingsBizStateCode').value,
    businessAddress:document.getElementById('settingsBizAddress').value,
    businessPhone:document.getElementById('settingsBizPhone').value,
    businessEmail:document.getElementById('settingsBizEmail').value,
    businessPan:document.getElementById('settingsBizPan').value,
    bankName:document.getElementById('settingsBankName').value,
    bankAcc:document.getElementById('settingsBankAcc').value,
    bankIfsc:document.getElementById('settingsBankIfsc').value,
    invPrefix:document.getElementById('settingsInvPrefix').value,
    nextInvoiceNo:parseInt(document.getElementById('settingsNextInvNo').value)||1,
    terms:document.getElementById('settingsTerms').value
  };
  set(STORAGE.settings, {...s,...updates});
  showToast('Settings saved');
  populateAllClientDropdowns();
}

async function setupGoogleSheets() {
  const s = get(STORAGE.settings,{});
  if (!s.apiUrl||!s.sheetId) { showToast('Save API URL and Sheet ID first','warning'); return; }
  showLoader();
  try {
    const r = await callApi('setupSheets',{});
    if (r.success) showToast('Google Sheets initialized!');
    else showToast('Setup failed: '+r.error,'error');
  } catch(e) { showToast('Connection error: '+e.message,'error'); }
  hideLoader();
}

async function testConnection() {
  const s = get(STORAGE.settings,{});
  if (!s.apiUrl) { showToast('Enter API URL first','warning'); return; }
  showLoader();
  try {
    const r = await fetch(s.apiUrl);
    const d = await r.json();
    showToast(d.status==='OK' ? 'Connected successfully!' : 'Connected but unexpected response','success');
  } catch(e) { showToast('Failed: '+e.message,'error'); }
  hideLoader();
}

// ===== API =====
async function callApi(action, data) {
  const s = get(STORAGE.settings,{});
  if (!s.apiUrl) throw new Error('API URL not configured in Settings');
  const response = await fetch(s.apiUrl, {
    method:'POST', headers:{'Content-Type':'text/plain'},
    body: JSON.stringify({action, data, sheetId:s.sheetId})
  });
  return await response.json();
}

async function syncToSheets(action, data) {
  try { const r = await callApi(action, data); if (!r.success) console.warn('Sync:', r.error); }
  catch(e) { console.log('Offline mode:', e.message); }
}

async function syncFromSheets() {
  const s = get(STORAGE.settings,{});
  if (!s.apiUrl||!s.sheetId) { showToast('Configure API URL and Sheet ID in Settings first','warning'); return; }
  showLoader();
  showToast('Syncing data from Google Sheets...','success');
  try {
    const r = await callApi('getAll',{});
    if (!r.success) { showToast('Sync failed: '+(r.error||'Unknown error'),'error'); hideLoader(); return; }

    // === GST Clients ===
    if (r.gstClients && r.gstClients.length) {
      console.log('Raw gstClients from Sheets:', JSON.stringify(r.gstClients[0]));
      console.log('All keys:', Object.keys(r.gstClients[0]));
      const mapped = r.gstClients.map(row => {
        // Try all possible key formats (header-based, camelCase, lowercase)
        const val = (keys) => {
          for (const k of keys) {
            if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]);
          }
          return '';
        };
        return {
          id: val(['ID','id','Id']) || uid(),
          clientName: val(['Client Name','clientName','client_name','ClientName']),
          gstin: val(['GSTIN','gstin','Gstin']),
          tradeName: val(['Trade Name','tradeName','trade_name','TradeName']),
          regType: val(['Reg Type','regType','reg_type','RegType']) || 'Regular',
          state: val(['State','state']),
          address: val(['Address','address']),
          mobile: val(['Mobile','mobile','Phone','phone']),
          email: val(['Email','email']),
          gstUsername: val(['GST Username','gstUsername','gst_username']),
          gstPassword: val(['GST Password','gstPassword','gst_password']),
          filingFrequency: val(['Filing Frequency','filingFrequency','filing_frequency']) || 'Monthly',
          status: val(['Status','status']) || 'Active',
          notes: val(['Notes','notes']),
          createdAt: val(['Created At','createdAt','created_at']) || new Date().toISOString()
        };
      });
      console.log('Mapped gstClients[0]:', JSON.stringify(mapped[0]));
      set(STORAGE.gstClients, mapped);
    }

    // === Invoices ===
    if (r.invoices && r.invoices.length) {
      console.log('Raw invoices[0]:', JSON.stringify(r.invoices[0]));
      const mapped = r.invoices.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return row[k]; } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          invoiceNumber: val(['Invoice Number','invoice_number','invoiceNumber']),
          invoiceDate: val(['Invoice Date','invoice_date','invoiceDate']),
          dueDate: val(['Due Date','due_date','dueDate']),
          invoiceType: val(['Invoice Type','invoice_type','invoiceType']) || 'B2B',
          customerName: val(['Customer Name','customer_name','customerName']),
          customerGstin: val(['Customer GSTIN','customer_gstin','customerGstin']),
          customerAddress: val(['Customer Address','customer_address','customerAddress']),
          customerState: val(['Customer State','customer_state','customerState']),
          customerStateCode: val(['Customer State Code','customer_state_code','customerStateCode']),
          customerPhone: val(['Customer Phone','customer_phone','customerPhone']),
          taxableAmount: num(['Taxable Amount','taxable_amount','taxableAmount']),
          cgstAmount: num(['CGST','cgst','cgstAmount']),
          sgstAmount: num(['SGST','sgst','sgstAmount']),
          igstAmount: num(['IGST','igst','igstAmount']),
          grandTotal: num(['Grand Total','grand_total','grandTotal']),
          items: row.items || [],
          notes: val(['Notes','notes']),
          createdBy: val(['Created By','created_by','createdBy']),
          createdAt: val(['Created At','created_at','createdAt']),
          status: val(['Status','status']) || 'Unpaid'
        };
      });
      set(STORAGE.invoices, mapped);
    }

    // === Customers ===
    if (r.customers && r.customers.length) {
      const mapped = r.customers.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          name: val(['Name','name']),
          gstin: val(['GSTIN','gstin']),
          address: val(['Address','address']),
          state: val(['State','state']),
          stateCode: val(['State Code','stateCode','state_code']),
          phone: val(['Phone','phone']),
          email: val(['Email','email']),
          type: val(['Type','type']) || 'B2B',
          createdAt: val(['Created At','createdAt','created_at'])
        };
      });
      set(STORAGE.customers, mapped);
    }

    // === Products ===
    if (r.products && r.products.length) {
      const mapped = r.products.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          name: val(['Name','name']),
          hsn: val(['HSN','hsn']),
          description: val(['Description','description']),
          unit: val(['Unit','unit']) || 'Nos',
          rate: num(['Rate','rate']),
          gstRate: num(['GST Rate','gstRate','gst_rate']) || 18,
          createdAt: val(['Created At','createdAt','created_at'])
        };
      });
      set(STORAGE.products, mapped);
    }

    // === Expenses ===
    if (r.expenses && r.expenses.length) {
      const mapped = r.expenses.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          voucherNo: val(['Voucher No','voucherNo','voucher_no']),
          date: val(['Date','date']),
          category: val(['Category','category']),
          vendor: val(['Vendor','vendor']),
          amount: num(['Amount','amount']),
          gstRate: num(['GST Rate','gstRate','gst_rate']),
          gstAmount: num(['GST Amount','gstAmount','gst_amount']),
          total: num(['Total','total']),
          paymentMethod: val(['Payment Method','paymentMethod','payment_method']) || 'Cash',
          description: val(['Description','description']),
          createdBy: val(['Created By','createdBy','created_by'])
        };
      });
      set(STORAGE.expenses, mapped);
    }

    // === Receipts ===
    if (r.receipts && r.receipts.length) {
      const mapped = r.receipts.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          receiptNo: val(['Receipt No','receiptNo','receipt_no']),
          date: val(['Date','date']),
          customerName: val(['Customer Name','customerName','customer_name']),
          invoiceNo: val(['Invoice No','invoiceNo','invoice_no']),
          amount: num(['Amount','amount']),
          paymentMethod: val(['Payment Method','paymentMethod','payment_method']) || 'Cash',
          bankRef: val(['Bank/UPI Ref','bankRef','bank_ref']),
          notes: val(['Notes','notes']),
          createdBy: val(['Created By','createdBy','created_by'])
        };
      });
      set(STORAGE.receipts, mapped);
    }

    // === Payments ===
    if (r.payments && r.payments.length) {
      const mapped = r.payments.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          paymentNo: val(['Payment No','paymentNo','payment_no']),
          date: val(['Date','date']),
          vendor: val(['Vendor','vendor']),
          amount: num(['Amount','amount']),
          paymentMethod: val(['Payment Method','paymentMethod','payment_method']) || 'Cash',
          bankRef: val(['Bank Ref','bankRef','bank_ref']),
          notes: val(['Notes','notes']),
          createdBy: val(['Created By','createdBy','created_by'])
        };
      });
      set(STORAGE.payments, mapped);
    }

    // === Sales Data ===
    if (r.salesData && r.salesData.length) {
      const mapped = r.salesData.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          clientGstin: val(['Client GSTIN','clientGstin']),
          clientName: val(['Client Name','clientName']),
          date: val(['Date','date']),
          invoiceNo: val(['Invoice No','invoiceNo']),
          invoiceType: val(['Invoice Type','invoiceType']) || 'B2B',
          partyName: val(['Party Name','partyName']),
          partyGstin: val(['Party GSTIN','partyGstin']),
          hsn: val(['HSN','hsn']),
          description: val(['Description','description']),
          taxableValue: num(['Taxable Value','taxableValue']),
          cgstRate: num(['CGST Rate','cgstRate']),
          cgst: num(['CGST','cgst']),
          sgstRate: num(['SGST Rate','sgstRate']),
          sgst: num(['SGST','sgst']),
          igstRate: num(['IGST Rate','igstRate']),
          igst: num(['IGST','igst']),
          totalGst: num(['Total GST','totalGst']),
          grossTotal: num(['Invoice Value','grossTotal'])
        };
      });
      set(STORAGE.salesData, mapped);
    }

    // === Purchase Data ===
    if (r.purchaseData && r.purchaseData.length) {
      const mapped = r.purchaseData.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          clientGstin: val(['Client GSTIN','clientGstin']),
          clientName: val(['Client Name','clientName']),
          date: val(['Date','date']),
          invoiceNo: val(['Invoice No','invoiceNo']),
          supplierName: val(['Supplier Name','supplierName']),
          supplierGstin: val(['Supplier GSTIN','supplierGstin']),
          hsn: val(['HSN','hsn']),
          taxableValue: num(['Taxable Value','taxableValue']),
          cgstRate: num(['CGST Rate','cgstRate']),
          cgstItc: num(['CGST ITC','cgstItc']),
          sgstRate: num(['SGST Rate','sgstRate']),
          sgstItc: num(['SGST ITC','sgstItc']),
          igstRate: num(['IGST Rate','igstRate']),
          igstItc: num(['IGST ITC','igstItc']),
          totalItc: num(['Total ITC','totalItc']),
          itcEligible: val(['ITC Eligible','itcEligible']) || 'Yes'
        };
      });
      set(STORAGE.purchaseData, mapped);
    }

    // === Credit Ledger ===
    if (r.creditLedger && r.creditLedger.length) {
      const mapped = r.creditLedger.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          clientGstin: val(['Client GSTIN','clientGstin']),
          clientName: val(['Client Name','clientName']),
          date: val(['Date','date']),
          description: val(['Description','description']),
          igstCredit: num(['IGST Credit','igstCredit']),
          cgstCredit: num(['CGST Credit','cgstCredit']),
          sgstCredit: num(['SGST/UTGST Credit','sgstCredit']),
          cessCredit: num(['CESS Credit','cessCredit']),
          igstDebit: num(['IGST Debit','igstDebit']),
          cgstDebit: num(['CGST Debit','cgstDebit']),
          sgstDebit: num(['SGST/UTGST Debit','sgstDebit']),
          cessDebit: num(['CESS Debit','cessDebit']),
          balIgst: num(['Balance IGST','balIgst']),
          balCgst: num(['Balance CGST','balCgst']),
          balSgst: num(['Balance SGST','balSgst']),
          balCess: num(['Balance CESS','balCess']),
          transType: val(['Transaction Type','transType']),
          reference: val(['Reference','reference'])
        };
      });
      set(STORAGE.creditLedger, mapped);
    }

    // === Cash Ledger ===
    if (r.cashLedger && r.cashLedger.length) {
      const mapped = r.cashLedger.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          clientGstin: val(['Client GSTIN','clientGstin']),
          clientName: val(['Client Name','clientName']),
          date: val(['Date','date']),
          description: val(['Description','description']),
          igstCredit: num(['IGST Credit','igstCredit']),
          cgstCredit: num(['CGST Credit','cgstCredit']),
          sgstCredit: num(['SGST/UTGST Credit','sgstCredit']),
          cessCredit: num(['CESS Credit','cessCredit']),
          igstDebit: num(['IGST Debit','igstDebit']),
          cgstDebit: num(['CGST Debit','cgstDebit']),
          sgstDebit: num(['SGST/UTGST Debit','sgstDebit']),
          cessDebit: num(['CESS Debit','cessDebit']),
          balIgst: num(['Balance IGST','balIgst']),
          balCgst: num(['Balance CGST','balCgst']),
          balSgst: num(['Balance SGST','balSgst']),
          balCess: num(['Balance CESS','balCess']),
          cin: val(['CIN/Reference','cin']),
          bank: val(['Bank','bank'])
        };
      });
      set(STORAGE.cashLedger, mapped);
    }

    // === ITC Setoff ===
    if (r.itcSetoff && r.itcSetoff.length) {
      const mapped = r.itcSetoff.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          clientGstin: val(['Client GSTIN','clientGstin']),
          clientName: val(['Client Name','clientName']),
          month: val(['Month','month']),
          year: val(['Year','year']),
          period: val(['Period','period']),
          outputIgst: num(['Output IGST','outputIgst']),
          outputCgst: num(['Output CGST','outputCgst']),
          outputSgst: num(['Output SGST','outputSgst']),
          itcIgstUsed: num(['ITC IGST Used','itcIgstUsed']),
          itcCgstUsed: num(['ITC CGST Used','itcCgstUsed']),
          itcSgstUsed: num(['ITC SGST Used','itcSgstUsed']),
          cashIgst: num(['Cash IGST','cashIgst']),
          cashCgst: num(['Cash CGST','cashCgst']),
          cashSgst: num(['Cash SGST','cashSgst']),
          remarks: val(['Remarks','remarks']),
          createdAt: val(['Created At','createdAt'])
        };
      });
      set(STORAGE.itcSetoff, mapped);
    }

    // === Return Status ===
    if (r.returnStatus && r.returnStatus.length) {
      const mapped = r.returnStatus.map(row => {
        const val = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null && row[k] !== '') return String(row[k]); } return ''; };
        const num = (keys) => { for (const k of keys) { if (row[k] !== undefined && row[k] !== null) return parseFloat(row[k]) || 0; } return 0; };
        return {
          id: val(['ID','id']) || uid(),
          clientGstin: val(['Client GSTIN','clientGstin']),
          clientName: val(['Client Name','clientName']),
          period: val(['Period','period']),
          month: val(['Month','month']),
          year: val(['Year','year']),
          gstr1Due: val(['GSTR1 Due','gstr1Due']),
          gstr1Filed: val(['GSTR1 Filed','gstr1Filed']),
          gstr1Status: val(['GSTR1 Status','gstr1Status']) || 'Pending',
          gstr3bDue: val(['GSTR3B Due','gstr3bDue']),
          gstr3bFiled: val(['GSTR3B Filed','gstr3bFiled']),
          gstr3bStatus: val(['GSTR3B Status','gstr3bStatus']) || 'Pending',
          lateFee: num(['Late Fee','lateFee']),
          interest: num(['Interest','interest']),
          remarks: val(['Remarks','remarks'])
        };
      });
      set(STORAGE.returnStatus, mapped);
    }

    // Refresh UI after sync
    populateAllClientDropdowns();
    const currentPage = document.querySelector('.page.active')?.id?.replace('page-','');
    if (currentPage) showPage(currentPage);

    showToast('All data synced from Google Sheets!','success');
  } catch(e) {
    showToast('Sync failed: '+e.message,'error');
    console.error('syncFromSheets error:', e);
  }
  hideLoader();
}

// ===== CLIENT DROPDOWNS =====
function populateAllClientDropdowns() {
  const clients = get(STORAGE.gstClients, []).filter(c => c.status === 'Active');
  const opts = '<option value="">-- Select Client --</option>' + clients.map(c =>
    `<option value="${c.id}" data-gstin="${c.gstin}">${c.clientName} (${c.gstin})</option>`).join('');
  
  ['salesUploadClient','salesManualClient','purchUploadClient','purchManualClient',
   'clUploadClient','clManualClient','cashUploadClient','cashManualClient',
   'itcClient','itcAutoClient','itcHistClient','rsClient'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.innerHTML = opts; }
  });
  
  // View dropdowns - "All Clients" option
  const allOpts = '<option value="">All Clients</option>' + clients.map(c =>
    `<option value="${c.gstin}">${c.clientName}</option>`).join('');
  ['salesViewClient','purchViewClient','clViewClient','cashViewClient','reportClient'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = allOpts;
  });
}

// ===== DASHBOARD =====
function refreshDashboard() {
  const invoices = get(STORAGE.invoices,[]);
  const clients = get(STORAGE.gstClients,[]);
  const rs = get(STORAGE.returnStatus,[]);
  const sales = get(STORAGE.salesData,[]);
  const purchase = get(STORAGE.purchaseData,[]);
  const cl = get(STORAGE.creditLedger,[]);
  
  const revenue = invoices.reduce((s,i)=>s+(i.grandTotal||0),0);
  const pending = rs.filter(r=>r.gstr3bStatus==='Pending'||r.gstr1Status==='Pending').length;
  const outputGst = sales.reduce((s,r)=>s+(parseFloat(r.totalGst||r['Total GST']||0)),0);
  const totalItc = purchase.filter(r=>r.itcEligible!=='No').reduce((s,r)=>s+(parseFloat(r.totalItc||r['Total ITC']||0)),0);
  
  let clBal = 0;
  if (cl.length > 0) {
    const last = cl[cl.length-1];
    clBal = (parseFloat(last.balIgst||0))+(parseFloat(last.balCgst||0))+(parseFloat(last.balSgst||0));
  }
  const netPayable = Math.max(0, outputGst - totalItc - clBal);
  
  document.getElementById('stat-invoices').textContent = invoices.length;
  document.getElementById('stat-revenue').textContent = fmtCur(revenue);
  document.getElementById('stat-pending').textContent = pending;
  document.getElementById('stat-clients').textContent = clients.filter(c=>c.status==='Active').length;
  document.getElementById('stat-itc').textContent = fmtCur(totalItc + clBal);
  document.getElementById('stat-payable').textContent = fmtCur(netPayable);
  
  // Recent invoices
  const div = document.getElementById('recentInvoices');
  div.innerHTML = invoices.length ? invoices.slice(0,5).map(i=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid var(--border)">
      <div><div style="font-weight:600;font-size:13px">${i.invoiceNumber}</div><div style="font-size:12px;color:var(--text2)">${i.customerName} · ${fmtDate(i.invoiceDate)}</div></div>
      <div style="text-align:right"><div style="font-weight:700">${fmtCur(i.grandTotal)}</div><span class="badge badge-${i.status==='Paid'?'green':'red'}">${i.status||'Unpaid'}</span></div>
    </div>`).join('') : '<div class="empty-state"><i class="fas fa-file-invoice"></i><p>No invoices yet</p></div>';
  
  const rsDiv = document.getElementById('returnStatusOverview');
  rsDiv.innerHTML = rs.length ? rs.slice(-5).reverse().map(r=>`
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border)">
      <div><div style="font-weight:600;font-size:13px">${r.clientName}</div><div style="font-size:12px;color:var(--text2)">${r.period||''}</div></div>
      <div style="display:flex;gap:4px">
        <span class="badge badge-${r.gstr1Status==='Filed'?'green':'red'}">1: ${r.gstr1Status||'Pending'}</span>
        <span class="badge badge-${r.gstr3bStatus==='Filed'?'green':'red'}">3B: ${r.gstr3bStatus||'Pending'}</span>
      </div>
    </div>`).join('') : '<div class="empty-state"><i class="fas fa-calendar"></i><p>No return data</p></div>';
}

// ===== INVOICES =====
function openInvoiceModal(id=null) {
  const cu = get(STORAGE.currentUser);
  // Check create permission for new, edit permission for existing
  if (!id && !hasPermission(cu, 'perm_invoices_create')) { showToast('No permission to create invoices','error'); return; }
  if (id && !hasPermission(cu, 'perm_invoices_edit')) { showToast('No permission to edit invoices','error'); return; }
  const s = get(STORAGE.settings,{});
  currentInvoiceItems = [];
  document.getElementById('editInvoiceId').value = id||'';
  document.getElementById('invoiceModalTitle').textContent = id ? 'Edit Invoice' : 'Create New Invoice';

  if (id) {
    const inv = get(STORAGE.invoices,[]).find(i=>i.id===id);
    if (inv) {
      document.getElementById('invDate').value = inv.invoiceDate;
      document.getElementById('invDueDate').value = inv.dueDate||'';
      document.getElementById('invType').value = inv.invoiceType||'B2B';
      document.getElementById('invCustName').value = inv.customerName;
      document.getElementById('invCustGstin').value = inv.customerGstin||'';
      document.getElementById('invCustAddr').value = inv.customerAddress||'';
      document.getElementById('invCustPhone').value = inv.customerPhone||'';
      document.getElementById('invNotes').value = inv.notes||'';
      currentInvoiceItems = JSON.parse(JSON.stringify(inv.items||[]));
    }
  } else {
    const today = new Date().toISOString().split('T')[0];
    const due = new Date(); due.setDate(due.getDate()+30);
    document.getElementById('invDate').value = today;
    document.getElementById('invDueDate').value = due.toISOString().split('T')[0];
    document.getElementById('invCustName').value = '';
    document.getElementById('invCustGstin').value = '';
    document.getElementById('invCustAddr').value = '';
    document.getElementById('invNotes').value = s.terms||'';
  }
  
  const custs = get(STORAGE.customers,[]);
  document.getElementById('invCustomer').innerHTML = '<option value="">-- Select or Enter Below --</option>' +
    custs.map(c=>`<option value="${c.id}">${c.name}${c.gstin?' ('+c.gstin+')':''}</option>`).join('');
  
  renderInvoiceItems();
  openModal('invoiceModal');
}

function addInvoiceItem() {
  currentInvoiceItems.push({description:'',hsn:'',qty:1,unit:'Nos',rate:0,discPct:0,gstRate:18,taxable:0,gstAmount:0,total:0});
  renderInvoiceItems();
}

function renderInvoiceItems() {
  const tbody = document.getElementById('invoiceItemsBody');
  if (!currentInvoiceItems.length) {
    tbody.innerHTML = `<tr><td colspan="12" style="text-align:center;padding:20px;color:var(--text3)">No items. Click "Add Item"</td></tr>`;
    return updateInvoiceTotals();
  }
  tbody.innerHTML = currentInvoiceItems.map((item,i) => `
    <tr>
      <td style="text-align:center;color:var(--text2)">${i+1}</td>
      <td><input class="item-input" placeholder="Description" value="${escHtml(item.description||'')}" onchange="updateItem(${i},'description',this.value)" style="min-width:150px"></td>
      <td><input class="item-input" placeholder="HSN" value="${item.hsn||''}" onchange="updateItem(${i},'hsn',this.value)" style="width:70px"></td>
      <td><input class="item-input" type="number" value="${item.qty}" min="0.01" step="0.01" oninput="updateItem(${i},'qty',this.value)" style="width:54px;text-align:right"></td>
      <td><select class="item-input" onchange="updateItem(${i},'unit',this.value)" style="width:60px">${['Nos','Kgs','Ltrs','Mtrs','Hrs','Days','Months'].map(u=>`<option ${item.unit===u?'selected':''}>${u}</option>`).join('')}</select></td>
      <td><input class="item-input" type="number" value="${item.rate}" min="0" step="0.01" oninput="updateItem(${i},'rate',this.value)" style="width:82px;text-align:right"></td>
      <td><input class="item-input" type="number" value="${item.discPct||0}" min="0" max="100" step="0.1" oninput="updateItem(${i},'discPct',this.value)" style="width:70px;text-align:right"></td>
      <td style="text-align:right;font-weight:600">${fmtNum(item.taxable)}</td>
      <td><select class="item-input" onchange="updateItem(${i},'gstRate',this.value)" style="width:62px">${[0,5,12,18,28].map(r=>`<option ${item.gstRate==r?'selected':''}>${r}</option>`).join('')}</select></td>
      <td style="text-align:right">${fmtNum(item.gstAmount)}</td>
      <td style="text-align:right;font-weight:700;color:var(--primary)">${fmtNum(item.total)}</td>
      <td><button class="btn-remove-item" onclick="removeItem(${i})"><i class="fas fa-times"></i></button></td>
    </tr>`).join('');
  updateInvoiceTotals();
}

function updateItem(idx,field,val) {
  const item = currentInvoiceItems[idx];
  if (['qty','rate','discPct','gstRate'].includes(field)) item[field] = parseFloat(val)||0;
  else item[field] = val;
  const subtotal = item.qty * item.rate;
  const disc = subtotal * (item.discPct||0)/100;
  item.taxable = subtotal - disc;
  item.gstAmount = item.taxable * item.gstRate/100;
  item.total = item.taxable + item.gstAmount;
  renderInvoiceItems();
}

function removeItem(idx) { currentInvoiceItems.splice(idx,1); renderInvoiceItems(); }

function updateInvoiceTotals() {
  const s = get(STORAGE.settings,{});
  const bizCode = s.businessStateCode||'33';
  const custCode = document.getElementById('invCustStateCode')?.value||'';
  const isInter = custCode && custCode !== bizCode;
  const subtotal = currentInvoiceItems.reduce((s,i)=>s+(i.qty*i.rate),0);
  const disc = currentInvoiceItems.reduce((s,i)=>s+(i.qty*i.rate*(i.discPct||0)/100),0);
  const taxable = currentInvoiceItems.reduce((s,i)=>s+i.taxable,0);
  const totalGst = currentInvoiceItems.reduce((s,i)=>s+i.gstAmount,0);
  document.getElementById('invSubtotal').textContent = fmtCur(subtotal);
  document.getElementById('invDiscount').textContent = fmtCur(disc);
  document.getElementById('invTaxable').textContent = fmtCur(taxable);
  document.getElementById('invCgst').textContent = fmtCur(isInter?0:totalGst/2);
  document.getElementById('invSgst').textContent = fmtCur(isInter?0:totalGst/2);
  document.getElementById('invIgst').textContent = fmtCur(isInter?totalGst:0);
  document.getElementById('invGrandTotal').textContent = fmtCur(taxable+totalGst);
}

function setStateCode() {
  const sel = document.getElementById('invCustState');
  const opt = sel.options[sel.selectedIndex];
  document.getElementById('invCustStateCode').value = opt.dataset.code||'';
  updateInvoiceTotals();
}

function fillCustomerDetails() {
  const id = document.getElementById('invCustomer').value;
  if (!id) return;
  const c = get(STORAGE.customers,[]).find(c=>c.id===id);
  if (!c) return;
  document.getElementById('invCustName').value = c.name;
  document.getElementById('invCustGstin').value = c.gstin||'';
  document.getElementById('invCustAddr').value = c.address||'';
  document.getElementById('invCustPhone').value = c.phone||'';
}

function saveInvoice() {
  const s = get(STORAGE.settings,{});
  if (!currentInvoiceItems.length) return showToast('Add at least one item','warning');
  const custName = document.getElementById('invCustName').value.trim();
  if (!custName) return showToast('Customer name required','warning');
  const editId = document.getElementById('editInvoiceId').value;
  const bizCode = s.businessStateCode||'33';
  const custCode = document.getElementById('invCustStateCode').value;
  const isInter = custCode && custCode !== bizCode;
  const taxable = currentInvoiceItems.reduce((s,i)=>s+i.taxable,0);
  const totalGst = currentInvoiceItems.reduce((s,i)=>s+i.gstAmount,0);
  const nextNo = s.nextInvoiceNo||1;
  let invNumber;
  if (editId) { invNumber = get(STORAGE.invoices,[]).find(i=>i.id===editId)?.invoiceNumber||''; }
  else { invNumber = `${s.invPrefix||'INV-'}${String(nextNo).padStart(4,'0')}`; }
  
  const invoice = {
    id: editId||uid(), invoiceNumber: invNumber,
    invoiceDate: document.getElementById('invDate').value,
    dueDate: document.getElementById('invDueDate').value,
    invoiceType: document.getElementById('invType').value,
    customerName: custName,
    customerGstin: document.getElementById('invCustGstin').value.toUpperCase(),
    customerAddress: document.getElementById('invCustAddr').value,
    customerState: document.getElementById('invCustState').value,
    customerStateCode: custCode,
    customerPhone: document.getElementById('invCustPhone').value,
    items: currentInvoiceItems,
    taxableAmount: taxable,
    cgstAmount: isInter?0:totalGst/2,
    sgstAmount: isInter?0:totalGst/2,
    igstAmount: isInter?totalGst:0,
    grandTotal: taxable+totalGst,
    notes: document.getElementById('invNotes').value,
    status: 'Unpaid',
    createdAt: new Date().toISOString(),
    createdBy: get(STORAGE.currentUser)?.name||'Unknown'
  };
  
  let invoices = get(STORAGE.invoices,[]);
  const idx = invoices.findIndex(i=>i.id===invoice.id);
  if (idx >= 0) invoices[idx] = invoice;
  else { invoices.unshift(invoice); if (!editId) { s.nextInvoiceNo = nextNo+1; set(STORAGE.settings,s); } }
  set(STORAGE.invoices, invoices);
  closeModal('invoiceModal');
  viewInvoice(invoice.id);
  showToast('Invoice saved!');
  syncToSheets('syncInvoice', invoice);
}

function renderInvoices() {
  let invoices = get(STORAGE.invoices,[]);
  const search = (document.getElementById('invoiceSearch')?.value||'').toLowerCase();
  const typeF = document.getElementById('invoiceTypeFilter')?.value||'';
  const statusF = document.getElementById('invoiceStatusFilter')?.value||'';
  if (search) invoices = invoices.filter(i=>(i.invoiceNumber+i.customerName).toLowerCase().includes(search));
  if (typeF) invoices = invoices.filter(i=>i.invoiceType===typeF);
  if (statusF) invoices = invoices.filter(i=>(i.status||'Unpaid')===statusF);

  const cu = get(STORAGE.currentUser);
  const canEdit = hasPermission(cu, 'perm_invoices_edit');
  const canDelete = hasPermission(cu, 'perm_invoices_delete');
  const canCreate = hasPermission(cu, 'perm_invoices_create');
  // Hide/show Create Invoice button based on permission
  const createBtn = document.querySelector('#page-invoices .btn-primary[onclick*="openInvoiceModal"]');
  if (createBtn) createBtn.style.display = canCreate ? '' : 'none';

  const tbody = document.getElementById('invoicesTableBody');
  tbody.innerHTML = invoices.length ? invoices.map((inv,i)=>`
    <tr>
      <td>${i+1}</td>
      <td><strong>${inv.invoiceNumber}</strong></td>
      <td>${fmtDate(inv.invoiceDate)}</td>
      <td>${inv.customerName}</td>
      <td><span class="badge badge-blue">${inv.invoiceType}</span></td>
      <td class="text-right">${fmtCur(inv.taxableAmount)}</td>
      <td class="text-right">${fmtCur((inv.cgstAmount||0)+(inv.sgstAmount||0)+(inv.igstAmount||0))}</td>
      <td class="text-right"><strong>${fmtCur(inv.grandTotal)}</strong></td>
      <td><span class="badge badge-${inv.status==='Paid'?'green':inv.status==='Partial'?'yellow':'red'}">${inv.status||'Unpaid'}</span></td>
      <td>
        <div class="table-actions">
          <button class="btn btn-primary btn-sm btn-icon" onclick="viewInvoice('${inv.id}')" title="View"><i class="fas fa-eye"></i></button>
          ${canEdit ? `<button class="btn btn-outline btn-sm btn-icon" onclick="openInvoiceModal('${inv.id}')" title="Edit"><i class="fas fa-edit"></i></button>` : ''}
          ${canDelete ? `<button class="btn btn-danger btn-sm btn-icon" onclick="deleteInvoice('${inv.id}')" title="Delete"><i class="fas fa-trash"></i></button>` : ''}
        </div>
      </td>
    </tr>`).join('') : '<tr><td colspan="10" class="text-center" style="padding:40px;color:var(--text3)">No invoices</td></tr>';
}

function filterInvoices() { renderInvoices(); }

function deleteInvoice(id) {
  const cu = get(STORAGE.currentUser);
  if (!hasPermission(cu, 'perm_invoices_delete')) { showToast('No permission to delete invoices','error'); return; }
  if (!confirm('Delete this invoice?')) return;
  let invoices = get(STORAGE.invoices,[]);
  invoices = invoices.filter(i=>i.id!==id);
  set(STORAGE.invoices, invoices);
  renderInvoices();
  showToast('Invoice deleted');
}

function viewInvoice(id) {
  const inv = get(STORAGE.invoices,[]).find(i=>i.id===id);
  if (!inv) return;
  currentPreviewInvoiceId = id;
  const s = get(STORAGE.settings,{});
  document.getElementById('invoicePreviewContent').innerHTML = generateInvoiceHTML(inv,s);
  openModal('invoicePreviewModal');
}

function generateInvoiceHTML(inv, s) {
  const isInter = inv.igstAmount > 0;
  const totalGst = isInter ? inv.igstAmount : (inv.cgstAmount+inv.sgstAmount);
  const totalDisc = inv.items.reduce((sum,i)=>sum+(i.qty*i.rate*(i.discPct||0)/100),0);
  
  const rows = inv.items.map((item,i)=>`
    <tr>
      <td style="text-align:center;color:#64748b;font-size:11px">${i+1}</td>
      <td style="font-family:monospace;font-size:10px;text-align:center">${item.hsn||'-'}</td>
      <td>${escHtml(item.description||'-')}</td>
      <td style="text-align:center">${item.qty} ${item.unit||''}</td>
      <td style="text-align:right">${fmtNum(item.rate)}</td>
      ${totalDisc>0?`<td style="text-align:right;color:#059669">${fmtNum(item.qty*item.rate*(item.discPct||0)/100)}</td>`:''}
      <td style="text-align:right;font-weight:600">${fmtNum(item.taxable)}</td>
      <td style="text-align:center">${item.gstRate}%</td>
      <td style="text-align:right;color:#1e40af">${isInter?fmtNum(item.gstAmount):'-'}</td>
      <td style="text-align:right;color:#166534">${!isInter?fmtNum(item.gstAmount/2):'-'}</td>
      <td style="text-align:right;color:#166534">${!isInter?fmtNum(item.gstAmount/2):'-'}</td>
      <td style="text-align:right;font-weight:700">${fmtNum(item.total)}</td>
    </tr>`).join('');
  
  return `<div id="invPrintArea" style="font-family:'Segoe UI',Arial,sans-serif;background:white;border-radius:10px;overflow:hidden;max-width:794px;margin:0 auto">
    <div style="background:linear-gradient(135deg,#0f172a,#1e3a5f,#1e40af);color:white;display:flex;min-height:120px">
      <div style="flex:1;padding:28px 30px">
        <div style="font-size:22px;font-weight:800;color:#f59e0b;letter-spacing:-0.5px">${escHtml(s.businessName||'Your Business')}</div>
        <div style="font-size:11px;opacity:0.8;margin-top:6px;line-height:1.8">
          ${s.businessAddress||''}<br>
          GSTIN: ${s.businessGstin||'N/A'} | State: ${s.businessState||''} (${s.businessStateCode||''})<br>
          ${s.businessPhone?'Ph: '+s.businessPhone:''} ${s.businessEmail?'| '+s.businessEmail:''}
        </div>
      </div>
      <div style="width:180px;background:rgba(255,255,255,0.08);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px">
        <div style="background:#f59e0b;color:#0f172a;padding:8px 18px;border-radius:6px;font-size:15px;font-weight:800;letter-spacing:1px">TAX INVOICE</div>
        <div style="color:rgba(255,255,255,0.6);font-size:11px;margin-top:6px">${inv.invoiceType}</div>
      </div>
    </div>
    <div style="background:#f0f4f8;padding:14px 30px;display:flex;gap:32px;border-bottom:3px solid #0f172a">
      ${[['Invoice No',inv.invoiceNumber],['Date',fmtDate(inv.invoiceDate)],['Due Date',fmtDate(inv.dueDate)],['Place of Supply',inv.customerState+' ('+inv.customerStateCode+')']].map(([l,v])=>`
        <div><div style="font-size:9px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.8px">${l}</div><div style="font-size:13px;font-weight:700;color:#0f172a;margin-top:2px">${v||'-'}</div></div>`).join('')}
    </div>
    <div style="display:flex;padding:20px 30px;gap:20px">
      ${['BILL TO','SHIP TO'].map(label=>`
        <div style="flex:1;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden">
          <div style="background:#0f172a;color:white;padding:7px 14px;font-size:11px;font-weight:700;letter-spacing:0.5px">${label}</div>
          <div style="padding:14px">
            <div style="font-size:14px;font-weight:700;color:#0f172a">${escHtml(inv.customerName)}</div>
            <div style="font-size:11px;color:#64748b;margin-top:4px;line-height:1.6">${escHtml(inv.customerAddress||'')} ${inv.customerState}</div>
            ${inv.customerGstin?`<div style="font-size:11px;font-weight:600;color:#1e40af;margin-top:4px">GSTIN: ${inv.customerGstin}</div>`:''}
            ${inv.customerPhone?`<div style="font-size:11px;color:#64748b">Ph: ${inv.customerPhone}</div>`:''}
          </div>
        </div>`).join('')}
    </div>
    <div style="padding:0 30px 20px">
      <table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead>
          <tr style="background:#0f172a">
            <th style="color:white;padding:10px;text-align:center;font-size:10px">#</th>
            <th style="color:white;padding:10px;text-align:center;font-size:10px">HSN</th>
            <th style="color:white;padding:10px;text-align:left;font-size:10px">Description</th>
            <th style="color:white;padding:10px;text-align:center;font-size:10px">Qty</th>
            <th style="color:white;padding:10px;text-align:right;font-size:10px">Rate</th>
            ${totalDisc>0?'<th style="color:white;padding:10px;text-align:right;font-size:10px">Disc</th>':''}
            <th style="color:white;padding:10px;text-align:right;font-size:10px">Taxable</th>
            <th style="color:white;padding:10px;text-align:center;font-size:10px">GST%</th>
            <th style="color:white;padding:10px;text-align:right;font-size:10px">IGST</th>
            <th style="color:white;padding:10px;text-align:right;font-size:10px">CGST</th>
            <th style="color:white;padding:10px;text-align:right;font-size:10px">SGST</th>
            <th style="color:white;padding:10px;text-align:right;font-size:10px">Total</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
        <tfoot>
          <tr style="background:#f8fafc;font-weight:700;border-top:2px solid #e2e8f0">
            <td colspan="${4+(totalDisc>0?1:0)}" style="padding:10px;text-align:right;color:#64748b;font-size:12px">TOTAL</td>
            <td></td>
            <td style="padding:10px;text-align:right">${fmtNum(inv.taxableAmount)}</td>
            <td></td>
            <td style="padding:10px;text-align:right;color:#1e40af">${isInter?fmtNum(inv.igstAmount):'-'}</td>
            <td style="padding:10px;text-align:right;color:#166534">${!isInter?fmtNum(inv.cgstAmount):'-'}</td>
            <td style="padding:10px;text-align:right;color:#166534">${!isInter?fmtNum(inv.sgstAmount):'-'}</td>
            <td style="padding:10px;text-align:right;font-size:14px;font-weight:800;color:#0f172a">${fmtNum(inv.grandTotal)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
    <div style="display:flex;padding:0 30px 20px;gap:20px">
      <div style="flex:1">
        <div style="background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:14px">
          <div style="font-size:9px;font-weight:700;color:#92400e;text-transform:uppercase;margin-bottom:5px">Amount in Words</div>
          <div style="font-size:12px;font-weight:600;color:#78350f">${numberToWords(inv.grandTotal)} Only</div>
        </div>
        ${inv.notes?`<div style="margin-top:10px;font-size:11px;color:#64748b;padding:10px;background:#f8fafc;border-radius:6px"><strong>Terms & Notes:</strong><br>${escHtml(inv.notes)}</div>`:''}
        ${s.bankName?`<div style="margin-top:10px;font-size:11px;color:#64748b;padding:10px;background:#f8fafc;border-radius:6px"><strong>Bank:</strong> ${s.bankName} | A/c: ${s.bankAcc} | IFSC: ${s.bankIfsc}</div>`:''}
      </div>
      <div style="width:280px">
        ${[['Subtotal',inv.taxableAmount+totalDisc],totalDisc>0?['Discount (-)',totalDisc]:null,['Taxable',inv.taxableAmount],
          isInter?['IGST',inv.igstAmount]:null,!isInter?['CGST',inv.cgstAmount]:null,!isInter?['SGST',inv.sgstAmount]:null]
          .filter(Boolean).map(([l,v])=>`<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid #f1f5f9;font-size:12px"><span style="color:#64748b">${l}</span><span style="font-weight:600">${fmtCur(v)}</span></div>`).join('')}
        <div style="display:flex;justify-content:space-between;padding:12px 0;border-top:2px solid #0f172a;font-size:16px;font-weight:800;color:#0f172a"><span>Grand Total</span><span>${fmtCur(inv.grandTotal)}</span></div>
      </div>
    </div>
    <div style="display:flex;justify-content:space-between;padding:0 30px 20px;border-top:1px solid #e2e8f0;padding-top:16px;margin-top:4px">
      <div style="text-align:center"><div style="border-top:1px solid #0f172a;width:160px;margin-bottom:6px"></div><div style="font-size:10px;color:#64748b;font-weight:600">Receiver's Signature</div></div>
      <div style="text-align:right">
        <div style="font-size:12px;color:#64748b;margin-bottom:28px">For ${escHtml(s.businessName||'')}</div>
        <div style="border-top:1px solid #0f172a;width:160px;margin-left:auto;margin-bottom:6px"></div>
        <div style="font-size:10px;color:#64748b;font-weight:600">Authorised Signatory</div>
      </div>
    </div>
    <div style="background:#0f172a;color:rgba(255,255,255,0.7);padding:10px 30px;font-size:10px;text-align:center">
      Computer Generated Invoice | GST Invoice Pro v3.0 | ${escHtml(s.businessName||'')} | GSTIN: ${s.businessGstin||'N/A'}
    </div>
  </div>`;
}

function exportInvoicePdf() {
  const el = document.getElementById('invPrintArea');
  if (!el) return showToast('No invoice to export','warning');
  const inv = get(STORAGE.invoices,[]).find(i=>i.id===currentPreviewInvoiceId);
  const filename = inv ? `Invoice_${inv.invoiceNumber}.pdf` : 'invoice.pdf';
  const opt = {
    margin: [8,8,8,8], filename: filename,
    image: {type:'jpeg',quality:0.98},
    html2canvas: {scale:2, useCORS:true},
    jsPDF: {unit:'mm',format:'a4',orientation:'portrait'}
  };
  html2pdf().set(opt).from(el).save();
  showToast('Exporting PDF...');
}

function exportInvoicesToExcel() {
  const invoices = get(STORAGE.invoices,[]);
  const rows = [['Invoice No','Date','Due Date','Type','Customer','GSTIN','Taxable','CGST','SGST','IGST','Total','Status']];
  invoices.forEach(i=>rows.push([i.invoiceNumber,i.invoiceDate,i.dueDate,i.invoiceType,i.customerName,i.customerGstin||'',i.taxableAmount,i.cgstAmount||0,i.sgstAmount||0,i.igstAmount||0,i.grandTotal,i.status||'Unpaid']));
  exportToExcel(rows, 'Invoices');
}

// ===== GST CLIENTS =====
function openGstClientModal(id=null) {
  document.getElementById('editGstClientId').value = id||'';
  document.getElementById('gstClientModalTitle').textContent = id ? 'Edit GST Client' : 'Add GST Client';
  if (id) {
    const c = get(STORAGE.gstClients,[]).find(c=>c.id===id);
    if (c) {
      ['gcName','gcGstin','gcTrade','gcRegType','gcState','gcMobile','gcEmail','gcFreq','gcGstUser','gcStatus','gcAddress','gcNotes'].forEach(elId=>{
        const key = {gcName:'clientName',gcGstin:'gstin',gcTrade:'tradeName',gcRegType:'regType',gcState:'state',gcMobile:'mobile',gcEmail:'email',gcFreq:'filingFrequency',gcGstUser:'gstUsername',gcStatus:'status',gcAddress:'address',gcNotes:'notes'}[elId];
        const el = document.getElementById(elId);
        if (el&&c[key]!==undefined) el.value = c[key];
      });
    }
  } else {
    ['gcName','gcGstin','gcTrade','gcMobile','gcEmail','gcGstUser','gcAddress','gcNotes'].forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
    document.getElementById('gcRegType').value = 'Regular';
    document.getElementById('gcState').value = 'Tamil Nadu';
    document.getElementById('gcFreq').value = 'Monthly';
    document.getElementById('gcStatus').value = 'Active';
  }
  openModal('gstClientModal');
}

function saveGstClient() {
  const name = document.getElementById('gcName').value.trim();
  const gstin = document.getElementById('gcGstin').value.trim().toUpperCase();
  if (!name) return showToast('Client name required','warning');
  if (!gstin) return showToast('GSTIN required','warning');
  
  const id = document.getElementById('editGstClientId').value;
  const client = {
    id: id||uid(), clientName:name, gstin:gstin,
    tradeName:document.getElementById('gcTrade').value,
    regType:document.getElementById('gcRegType').value,
    state:document.getElementById('gcState').value,
    mobile:document.getElementById('gcMobile').value,
    email:document.getElementById('gcEmail').value,
    filingFrequency:document.getElementById('gcFreq').value,
    gstUsername:document.getElementById('gcGstUser').value,
    gstPassword:document.getElementById('gcGstPass').value,
    address:document.getElementById('gcAddress').value,
    status:document.getElementById('gcStatus').value,
    notes:document.getElementById('gcNotes').value,
    createdAt:new Date().toISOString()
  };
  
  let clients = get(STORAGE.gstClients,[]);
  const idx = clients.findIndex(c=>c.id===client.id);
  if (idx>=0) clients[idx]=client; else clients.push(client);
  set(STORAGE.gstClients, clients);
  closeModal('gstClientModal');
  renderGstClients();
  populateAllClientDropdowns();
  showToast('Client saved');
  syncToSheets('syncGstClient', client);
}

function renderGstClients() {
  let clients = get(STORAGE.gstClients,[]);
  const search = (document.getElementById('clientSearch')?.value||'').toLowerCase();
  const status = document.getElementById('clientStatusFilter')?.value||'';
  if (search) clients = clients.filter(c=>(c.clientName+c.gstin).toLowerCase().includes(search));
  if (status) clients = clients.filter(c=>c.status===status);
  
  const tbody = document.getElementById('gstClientsBody');
  tbody.innerHTML = clients.length ? clients.map((c,i)=>`
    <tr>
      <td>${i+1}</td>
      <td><strong>${c.clientName}</strong><br><small style="color:var(--text2)">${c.tradeName||''}</small></td>
      <td class="font-mono">${c.gstin}</td>
      <td>${c.mobile||'-'}</td>
      <td><span class="badge badge-blue">${c.filingFrequency||'Monthly'}</span></td>
      <td><span class="badge badge-${c.status==='Active'?'green':'gray'}">${c.status}</span></td>
      <td>
        <div class="table-actions">
          <button class="btn btn-outline btn-sm btn-icon" onclick="openGstClientModal('${c.id}')" title="Edit"><i class="fas fa-edit"></i></button>
          <button class="btn btn-danger btn-sm btn-icon" onclick="deleteGstClient('${c.id}')" title="Delete"><i class="fas fa-trash"></i></button>
        </div>
      </td>
    </tr>`).join('') : '<tr><td colspan="7" class="text-center" style="padding:40px;color:var(--text3)">No clients added</td></tr>';
}

function filterGstClients() { renderGstClients(); }

function deleteGstClient(id) {
  if (!confirm('Delete this client?')) return;
  let clients = get(STORAGE.gstClients,[]);
  set(STORAGE.gstClients, clients.filter(c=>c.id!==id));
  renderGstClients();
  populateAllClientDropdowns();
  showToast('Client deleted');
}

// ===== RETURN STATUS =====
function populateRsClientFilter() {
  const clients = get(STORAGE.gstClients,[]);
  const opts = '<option value="">All Clients</option>' + clients.map(c=>`<option value="${c.gstin}">${c.clientName}</option>`).join('');
  const el = document.getElementById('rsClientFilter');
  if (el) el.innerHTML = opts;
  
  const rsEl = document.getElementById('rsClient');
  if (rsEl) rsEl.innerHTML = '<option value="">-- Select --</option>' + clients.map(c=>`<option value="${c.id}" data-gstin="${c.gstin}" data-name="${c.clientName}">${c.clientName}</option>`).join('');
}

function openReturnStatusModal() {
  populateRsClientFilter();
  const today = new Date();
  document.getElementById('rsMonth').value = String(today.getMonth()+1).padStart(2,'0');
  document.getElementById('rsYear').value = today.getFullYear().toString();
  openModal('returnStatusModal');
}

function saveReturnStatus() {
  const clientSel = document.getElementById('rsClient');
  const opt = clientSel.options[clientSel.selectedIndex];
  if (!opt.value) return showToast('Select a client','warning');
  
  const month = document.getElementById('rsMonth').value;
  const year = document.getElementById('rsYear').value;
  const gstin = opt.dataset.gstin||'';
  const name = opt.dataset.name||opt.text;
  
  const record = {
    id: 'RS_'+gstin+'_'+month+'_'+year, clientGstin:gstin, clientName:name,
    period:month+'/'+year, month, year,
    gstr1Due:document.getElementById('rsGstr1Due').value,
    gstr1Filed:document.getElementById('rsGstr1Filed').value,
    gstr1Status:document.getElementById('rsGstr1Status').value,
    gstr3bDue:document.getElementById('rsGstr3bDue').value,
    gstr3bFiled:document.getElementById('rsGstr3bFiled').value,
    gstr3bStatus:document.getElementById('rsGstr3bStatus').value,
    lateFee:parseFloat(document.getElementById('rsLateFee').value)||0,
    interest:parseFloat(document.getElementById('rsInterest').value)||0,
    remarks:document.getElementById('rsRemarks').value
  };
  
  let rs = get(STORAGE.returnStatus,[]);
  const idx = rs.findIndex(r=>r.id===record.id);
  if (idx>=0) rs[idx]=record; else rs.push(record);
  set(STORAGE.returnStatus, rs);
  closeModal('returnStatusModal');
  renderReturnStatus();
  showToast('Return status saved');
  syncToSheets('syncReturnStatus', record);
}

function renderReturnStatus() {
  let rs = get(STORAGE.returnStatus,[]);
  const clientF = document.getElementById('rsClientFilter')?.value||'';
  const monthF = document.getElementById('rsMonthFilter')?.value||'';
  const yearF = document.getElementById('rsYearFilter')?.value||'';
  if (clientF) rs = rs.filter(r=>r.clientGstin===clientF);
  if (monthF) rs = rs.filter(r=>r.month===monthF);
  if (yearF) rs = rs.filter(r=>r.year===yearF);
  
  const tbody = document.getElementById('returnStatusBody');
  tbody.innerHTML = rs.length ? rs.map(r=>`
    <tr>
      <td><strong>${r.clientName}</strong></td>
      <td class="font-mono">${r.clientGstin}</td>
      <td>${r.period}</td>
      <td>${r.gstr1Due||'-'}</td>
      <td>${r.gstr1Filed||'-'}</td>
      <td><span class="badge badge-${r.gstr1Status==='Filed'?'green':'red'}">${r.gstr1Status||'Pending'}</span></td>
      <td>${r.gstr3bDue||'-'}</td>
      <td>${r.gstr3bFiled||'-'}</td>
      <td><span class="badge badge-${r.gstr3bStatus==='Filed'?'green':'red'}">${r.gstr3bStatus||'Pending'}</span></td>
      <td>${r.lateFee?fmtCur(r.lateFee):'-'}</td>
      <td><button class="btn btn-danger btn-sm btn-icon" onclick="deleteReturnStatus('${r.id}')"><i class="fas fa-trash"></i></button></td>
    </tr>`).join('') : '<tr><td colspan="11" class="text-center" style="padding:40px;color:var(--text3)">No return data</td></tr>';
}

function filterReturnStatus() { renderReturnStatus(); }
function deleteReturnStatus(id) {
  if (!confirm('Delete?')) return;
  set(STORAGE.returnStatus, get(STORAGE.returnStatus,[]).filter(r=>r.id!==id));
  renderReturnStatus();
}

// ===== SALES UPLOAD =====
function updateSalesClientName() {
  const sel = document.getElementById('salesUploadClient');
  const opt = sel.options[sel.selectedIndex];
  document.getElementById('salesUploadGstin').value = opt.dataset?.gstin||'';
}
function updateSalesManualGstin() {
  const sel = document.getElementById('salesManualClient');
  const opt = sel.options[sel.selectedIndex];
  // Auto fill gstin display if needed
}

async function processSalesFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  let rows = await readExcelFile(file);
  // Auto-detect & skip leading blank rows (some files have blank row 1)
  while (rows.length && rows[0].every(c => c === null || c === undefined || String(c).trim() === '')) {
    rows.shift();
  }
  // Remove entirely blank columns (e.g., empty first column)
  if (rows.length) {
    const blankCols = [];
    for (let ci = rows[0].length - 1; ci >= 0; ci--) {
      if (rows.every(r => r[ci] === null || r[ci] === undefined || String(r[ci]).trim() === '')) blankCols.push(ci);
    }
    if (blankCols.length) rows = rows.map(r => r.filter((_, i) => !blankCols.includes(i)));
  }
  // Normalize headers from common Tally/Excel formats to standard format
  if (rows.length) {
    rows[0] = rows[0].map(h => {
      const hStr = String(h || '').trim();
      const hLower = hStr.toLowerCase();
      if (hLower === 'particulars' || hLower === 'party name' || hLower === 'party') return 'Party Name';
      if (hLower === 'voucher no.' || hLower === 'voucher no' || hLower === 'vch no.' || hLower === 'vch no') return 'Invoice No';
      if (hLower === 'voucher type' || hLower === 'vch type') return 'Invoice Type';
      if (hLower === 'gstin/uin' || hLower === 'gstin' || hLower === 'party gstin') return 'Party GSTIN';
      if (hLower === 'gst sales' || hLower === 'taxable value' || hLower === 'taxable') return 'Taxable Value';
      if (hLower === 'gross total' || hLower === 'invoice value') return 'Gross Total';
      if (hLower === 'rate' || hLower === 'gst rate' || hLower === 'tax rate') return 'RATE';
      if (hLower === 'rounded off') return 'Rounded Off';
      return hStr; // keep Date, CGST, SGST, IGST as-is
    });
  }
  salesUploadRows = rows;
  showUploadPreview('salesUploadPreview', rows, 'salesUploadActions');
}

function handleSalesDrop(e) {
  e.preventDefault();
  document.getElementById('salesFileInput').files = e.dataTransfer.files;
  processSalesFile({target:{files:e.dataTransfer.files}});
}

async function uploadSalesData() {
  const sel = document.getElementById('salesUploadClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return showToast('Select a client first','warning');
  if (!salesUploadRows.length) return showToast('No data to upload','warning');

  showLoader();
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  const gstin = client?.gstin||'';
  const name = client?.clientName||'';

  const headers = salesUploadRows[0] || [];
  const dataRows = salesUploadRows.slice(1);

  // Map rows to objects - handles Tally/Super Paulins format + standard format
  const mapped = dataRows.filter(row => row.some(c => c !== null && c !== undefined && String(c).trim() !== '')).map(row => {
    const obj = {};
    headers.forEach((h,i) => obj[h] = row[i]);

    // Parse values - support both standard and Tally formats
    // Use parseNum() to safely handle raw numbers AND comma-formatted strings
    const taxable = parseNum(obj['Taxable Value'] || obj['GST Sales']);
    const grossTotal = parseNum(obj['Gross Total']);
    const cgst = parseNum(obj.CGST || obj.cgst);
    const sgst = parseNum(obj.SGST || obj.sgst);
    const igst = parseNum(obj.IGST || obj.igst);
    const rate = parseNum(obj['RATE'] || obj['GST Rate'] || obj['CGST Rate']);

    // Determine CGST/SGST rates from RATE column (RATE = total GST%, so CGST=SGST=RATE/2 for intra-state)
    let cgstRate = parseNum(obj['CGST Rate']);
    let sgstRate = parseNum(obj['SGST Rate']);
    let igstRate = parseNum(obj['IGST Rate']);
    if (!cgstRate && !sgstRate && !igstRate && rate > 0) {
      if (igst > 0 && cgst === 0 && sgst === 0) {
        igstRate = rate;
      } else {
        cgstRate = rate / 2;
        sgstRate = rate / 2;
      }
    }

    const totalGst = cgst + sgst + igst;
    const invoiceValue = grossTotal > 0 ? grossTotal : (taxable + totalGst);

    // Map Invoice Type - normalize Tally "Sales" to "B2B"
    let invoiceType = obj['Invoice Type'] || obj.invoiceType || 'Sales';
    if (invoiceType.toLowerCase() === 'sales') invoiceType = 'B2B';

    // Format date properly - with raw:true, dates may be Date objects or Excel serial numbers
    let dateVal = obj.Date || obj.date || '';
    if (dateVal && typeof dateVal === 'number') {
      // Excel serial date number - convert to JS Date
      const excelEpoch = new Date(1899, 11, 30);
      const d = new Date(excelEpoch.getTime() + dateVal * 86400000);
      dateVal = d.toISOString().split('T')[0];
    } else if (dateVal && typeof dateVal === 'object' && dateVal instanceof Date) {
      dateVal = dateVal.toISOString().split('T')[0];
    } else if (dateVal && typeof dateVal === 'string') {
      const d = new Date(dateVal);
      if (!isNaN(d.getTime())) dateVal = d.toISOString().split('T')[0];
    }

    return {
      date: dateVal,
      invoiceNo: obj['Invoice No'] || obj['Voucher No.'] || obj.invoice_no || obj.invoiceNo || '',
      invoiceType: invoiceType,
      partyName: obj['Party Name'] || obj.Particulars || obj.partyName || '',
      partyGstin: obj['Party GSTIN'] || obj['GSTIN/UIN'] || obj.partyGstin || '',
      hsn: obj.HSN || obj.hsn || '',
      description: obj.Description || obj.description || '',
      taxableValue: taxable,
      cgstRate: cgstRate,
      cgst: cgst,
      sgstRate: sgstRate,
      sgst: sgst,
      igstRate: igstRate,
      igst: igst,
      totalGst: totalGst,
      grossTotal: invoiceValue,
      clientGstin: gstin, clientName: name
    };
  });

  let existing = get(STORAGE.salesData,[]);
  mapped.forEach(r => { r.id = uid(); existing.push(r); });
  set(STORAGE.salesData, existing);

  try {
    await callApi('bulkSyncSales', {clientGstin:gstin, clientName:name, rows:mapped});
    showToast(`${mapped.length} sales records uploaded to Google Sheets`);
  } catch(e) {
    showToast(`${mapped.length} records saved locally (offline)`, 'warning');
  }

  hideLoader();
  clearSalesUpload();
}

function clearSalesUpload() {
  salesUploadRows = [];
  document.getElementById('salesUploadPreview').innerHTML = '';
  document.getElementById('salesUploadActions').classList.add('hidden');
  document.getElementById('salesFileInput').value = '';
}

function calcSalesTax() {
  const taxable = parseFloat(document.getElementById('salesManualTaxable').value)||0;
  const cgstR = parseFloat(document.getElementById('salesManualCgstRate').value)||0;
  const sgstR = parseFloat(document.getElementById('salesManualSgstRate').value)||0;
  const igstR = parseFloat(document.getElementById('salesManualIgstRate').value)||0;
  document.getElementById('salesManualCgst').value = (taxable*cgstR/100).toFixed(2);
  document.getElementById('salesManualSgst').value = (taxable*sgstR/100).toFixed(2);
  document.getElementById('salesManualIgst').value = (taxable*igstR/100).toFixed(2);
}

function saveSalesManual() {
  const sel = document.getElementById('salesManualClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return showToast('Select a client','warning');
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  
  const taxable = parseFloat(document.getElementById('salesManualTaxable').value)||0;
  const cgst = parseFloat(document.getElementById('salesManualCgst').value)||0;
  const sgst = parseFloat(document.getElementById('salesManualSgst').value)||0;
  const igst = parseFloat(document.getElementById('salesManualIgst').value)||0;
  
  const record = {
    id:uid(), clientGstin:client?.gstin||'', clientName:client?.clientName||'',
    date:document.getElementById('salesManualDate').value,
    invoiceNo:document.getElementById('salesManualInvNo').value,
    invoiceType:document.getElementById('salesManualType').value,
    partyName:document.getElementById('salesManualParty').value,
    partyGstin:document.getElementById('salesManualPartyGstin').value,
    hsn:document.getElementById('salesManualHsn').value,
    taxableValue:taxable, cgstRate:parseFloat(document.getElementById('salesManualCgstRate').value)||0,
    cgst, sgstRate:parseFloat(document.getElementById('salesManualSgstRate').value)||0, sgst,
    igstRate:parseFloat(document.getElementById('salesManualIgstRate').value)||0, igst,
    totalGst:cgst+sgst+igst,
    grossTotal:taxable+cgst+sgst+igst
  };
  
  let data = get(STORAGE.salesData,[]);
  data.push(record);
  set(STORAGE.salesData, data);
  showToast('Sales entry saved');
  syncToSheets('bulkSyncSales', {clientGstin:record.clientGstin, clientName:record.clientName, rows:[record]});
}

function loadSalesView() {
  const clientGstin = document.getElementById('salesViewClient').value;
  const month = document.getElementById('salesViewMonth').value;
  const year = document.getElementById('salesViewYear').value;
  
  let data = get(STORAGE.salesData,[]);
  if (clientGstin) data = data.filter(r=>r.clientGstin===clientGstin||(r['Client GSTIN']===clientGstin));
  if (month) data = data.filter(r=>{ const d=new Date(r.date||r.Date); return d.getMonth()===parseInt(month)-1; });
  if (year) data = data.filter(r=>{ const d=new Date(r.date||r.Date); return d.getFullYear()===parseInt(year); });
  
  const tbody = document.getElementById('salesViewBody');
  const totals = {taxable:0,cgst:0,sgst:0,igst:0,total:0};
  
  tbody.innerHTML = data.length ? data.map(r=>{
    const tv=parseFloat(r.taxableValue||r['Taxable Value']||0);
    const cgst=parseFloat(r.cgst||r.CGST||0);
    const sgst=parseFloat(r.sgst||r.SGST||0);
    const igst=parseFloat(r.igst||r.IGST||0);
    const invVal=parseFloat(r.grossTotal||r['Gross Total']||0) || (tv+cgst+sgst+igst);
    totals.taxable+=tv; totals.cgst+=cgst; totals.sgst+=sgst; totals.igst+=igst; totals.total+=invVal;
    return `<tr>
      <td>${r.date||r.Date||'-'}</td>
      <td>${r.invoiceNo||r['Invoice No']||'-'}</td>
      <td><span class="badge badge-blue">${r.invoiceType||r['Invoice Type']||''}</span></td>
      <td>${r.partyName||r['Party Name']||'-'}</td>
      <td class="font-mono" style="font-size:11px">${r.partyGstin||r['Party GSTIN']||'-'}</td>
      <td>${r.hsn||r.HSN||'-'}</td>
      <td class="text-right">${fmtCur(tv)}</td>
      <td class="text-right">${fmtCur(cgst)}</td>
      <td class="text-right">${fmtCur(sgst)}</td>
      <td class="text-right">${fmtCur(igst)}</td>
      <td class="text-right"><strong>${fmtCur(invVal)}</strong></td>
      <td><button class="btn btn-danger btn-sm btn-icon" onclick="deleteSalesRow('${r.id}')"><i class="fas fa-trash"></i></button></td>
    </tr>`;
  }).join('') + `<tr style="background:#f0f9ff;font-weight:700">
    <td colspan="6" class="text-right">TOTAL</td>
    <td class="text-right">${fmtCur(totals.taxable)}</td>
    <td class="text-right">${fmtCur(totals.cgst)}</td>
    <td class="text-right">${fmtCur(totals.sgst)}</td>
    <td class="text-right">${fmtCur(totals.igst)}</td>
    <td class="text-right">${fmtCur(totals.total)}</td>
    <td></td>
  </tr>` : '<tr><td colspan="12" class="text-center" style="padding:40px;color:var(--text3)">No data found</td></tr>';
  
  document.getElementById('salesViewSummary').innerHTML = data.length ? `
    <div class="report-summary-grid">
      ${[['Invoices',data.length,'',''],['Taxable',fmtCur(totals.taxable),'rs-accent',''],['Total GST',fmtCur(totals.cgst+totals.sgst+totals.igst),'rs-green',''],['Invoice Value',fmtCur(totals.total),'rs-gold','']].map(([l,v,cls])=>`
        <div class="report-stat ${cls}"><div class="rs-label">${l}</div><div class="rs-value">${v}</div></div>`).join('')}
    </div>` : '';
}

function deleteSalesRow(id) {
  if (!confirm('Delete this entry?')) return;
  set(STORAGE.salesData, get(STORAGE.salesData,[]).filter(r=>r.id!==id));
  loadSalesView();
}

function exportSalesExcel() {
  const data = get(STORAGE.salesData,[]);
  const rows = [['Date','Invoice No','Type','Party','GSTIN','HSN','Taxable','CGST','SGST','IGST','Total']];
  data.forEach(r=>{
    const tv=parseFloat(r.taxableValue||r['Taxable Value']||0);
    const cg=parseFloat(r.cgst||r.CGST||0);
    const sg=parseFloat(r.sgst||r.SGST||0);
    const ig=parseFloat(r.igst||r.IGST||0);
    const total=parseFloat(r.grossTotal||r['Gross Total']||0)||(tv+cg+sg+ig);
    rows.push([r.date||r.Date,r.invoiceNo||r['Invoice No'],r.invoiceType||r['Invoice Type'],r.partyName||r['Party Name'],r.partyGstin||r['Party GSTIN'],r.hsn||r.HSN,tv,cg,sg,ig,total]);
  });
  exportToExcel(rows, 'Sales_Data');
}

// ===== PURCHASE UPLOAD =====
function updatePurchClientName() {
  const sel = document.getElementById('purchUploadClient');
  const opt = sel.options[sel.selectedIndex];
  document.getElementById('purchUploadGstin').value = opt.dataset?.gstin||'';
}

async function processPurchFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  let rows = await readExcelFile(file);
  // Auto-detect & skip leading blank rows
  while (rows.length && rows[0].every(c => c === null || c === undefined || String(c).trim() === '')) rows.shift();
  // Remove entirely blank columns
  if (rows.length) {
    const blankCols = [];
    for (let ci = rows[0].length - 1; ci >= 0; ci--) {
      if (rows.every(r => r[ci] === null || r[ci] === undefined || String(r[ci]).trim() === '')) blankCols.push(ci);
    }
    if (blankCols.length) rows = rows.map(r => r.filter((_, i) => !blankCols.includes(i)));
  }
  purchUploadRows = rows;
  showUploadPreview('purchUploadPreview', rows, 'purchUploadActions');
}

async function uploadPurchData() {
  const sel = document.getElementById('purchUploadClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return showToast('Select a client','warning');
  if (!purchUploadRows.length) return showToast('No data to upload','warning');
  
  showLoader();
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  const gstin = client?.gstin||'';
  const name = client?.clientName||'';
  
  const headers = purchUploadRows[0]||[];
  const dataRows = purchUploadRows.slice(1);
  const mapped = dataRows.map(row=>{
    const obj={};
    headers.forEach((h,i)=>obj[h]=row[i]);
    return {
      date:obj.Date||obj.date||'',
      invoiceNo:obj['Invoice No']||obj.invoiceNo||'',
      supplierName:obj['Supplier Name']||obj.supplierName||'',
      supplierGstin:obj['Supplier GSTIN']||obj.supplierGstin||'',
      hsn:obj.HSN||obj.hsn||'',
      taxableValue:parseFloat(obj['Taxable Value']||obj.taxable||0),
      cgstRate:parseFloat(obj['CGST Rate']||0),
      cgstItc:parseFloat(obj['CGST ITC']||obj.cgst||0),
      sgstRate:parseFloat(obj['SGST Rate']||0),
      sgstItc:parseFloat(obj['SGST ITC']||obj.sgst||0),
      igstRate:parseFloat(obj['IGST Rate']||0),
      igstItc:parseFloat(obj['IGST ITC']||obj.igst||0),
      totalItc:parseFloat(obj['Total ITC']||0),
      itcEligible:obj['ITC Eligible']||obj.eligible||'Yes',
      clientGstin:gstin, clientName:name
    };
  });
  
  let existing = get(STORAGE.purchaseData,[]);
  mapped.forEach(r=>{r.id=uid(); existing.push(r);});
  set(STORAGE.purchaseData, existing);
  
  try {
    await callApi('bulkSyncPurchase', {clientGstin:gstin, clientName:name, rows:mapped});
    showToast(`${mapped.length} purchase records uploaded`);
  } catch(e) { showToast(`${mapped.length} records saved locally`,'warning'); }
  
  hideLoader();
  clearPurchUpload();
}

function clearPurchUpload() {
  purchUploadRows=[];
  document.getElementById('purchUploadPreview').innerHTML='';
  document.getElementById('purchUploadActions').classList.add('hidden');
  document.getElementById('purchFileInput').value='';
}

function calcPurchTax() {
  const taxable = parseFloat(document.getElementById('purchManualTaxable').value)||0;
  document.getElementById('purchManualCgst').value = (taxable*(parseFloat(document.getElementById('purchManualCgstRate').value)||0)/100).toFixed(2);
  document.getElementById('purchManualSgst').value = (taxable*(parseFloat(document.getElementById('purchManualSgstRate').value)||0)/100).toFixed(2);
  document.getElementById('purchManualIgst').value = (taxable*(parseFloat(document.getElementById('purchManualIgstRate').value)||0)/100).toFixed(2);
}

function savePurchManual() {
  const sel = document.getElementById('purchManualClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return showToast('Select client','warning');
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  const cgstItc=parseFloat(document.getElementById('purchManualCgst').value)||0;
  const sgstItc=parseFloat(document.getElementById('purchManualSgst').value)||0;
  const igstItc=parseFloat(document.getElementById('purchManualIgst').value)||0;
  const record = {
    id:uid(), clientGstin:client?.gstin||'', clientName:client?.clientName||'',
    date:document.getElementById('purchManualDate').value,
    invoiceNo:document.getElementById('purchManualInvNo').value,
    supplierName:document.getElementById('purchManualSupplier').value,
    supplierGstin:document.getElementById('purchManualSupGstin').value,
    hsn:document.getElementById('purchManualHsn').value,
    taxableValue:parseFloat(document.getElementById('purchManualTaxable').value)||0,
    cgstItc, sgstItc, igstItc, totalItc:cgstItc+sgstItc+igstItc,
    itcEligible:document.getElementById('purchManualEligible').value
  };
  let data = get(STORAGE.purchaseData,[]);
  data.push(record);
  set(STORAGE.purchaseData, data);
  showToast('Purchase entry saved');
  syncToSheets('bulkSyncPurchase', {clientGstin:record.clientGstin, clientName:record.clientName, rows:[record]});
}

function loadPurchView() {
  const clientGstin = document.getElementById('purchViewClient').value;
  const month = document.getElementById('purchViewMonth').value;
  const year = document.getElementById('purchViewYear').value;
  let data = get(STORAGE.purchaseData,[]);
  if (clientGstin) data = data.filter(r=>r.clientGstin===clientGstin);
  if (month) data = data.filter(r=>{ const d=new Date(r.date||''); return d.getMonth()===parseInt(month)-1; });
  if (year) data = data.filter(r=>{ const d=new Date(r.date||''); return d.getFullYear()===parseInt(year); });
  
  const tbody = document.getElementById('purchViewBody');
  const tot = {taxable:0,cgst:0,sgst:0,igst:0,total:0};
  tbody.innerHTML = data.length ? data.map(r=>{
    const tv=parseFloat(r.taxableValue||0);
    const c=parseFloat(r.cgstItc||0); const sg=parseFloat(r.sgstItc||0); const ig=parseFloat(r.igstItc||0); const t=c+sg+ig;
    tot.taxable+=tv; tot.cgst+=c; tot.sgst+=sg; tot.igst+=ig; tot.total+=t;
    return `<tr>
      <td>${r.date||'-'}</td><td>${r.invoiceNo||'-'}</td><td>${r.supplierName||'-'}</td>
      <td class="font-mono" style="font-size:11px">${r.supplierGstin||'-'}</td><td>${r.hsn||'-'}</td>
      <td class="text-right">${fmtCur(tv)}</td><td class="text-right">${fmtCur(c)}</td>
      <td class="text-right">${fmtCur(sg)}</td><td class="text-right">${fmtCur(ig)}</td>
      <td class="text-right"><strong>${fmtCur(t)}</strong></td>
      <td><span class="badge badge-${r.itcEligible==='Yes'?'green':'red'}">${r.itcEligible||'Yes'}</span></td>
      <td><button class="btn btn-danger btn-sm btn-icon" onclick="deletePurchRow('${r.id}')"><i class="fas fa-trash"></i></button></td>
    </tr>`;
  }).join('') + `<tr style="background:#f0f9ff;font-weight:700">
    <td colspan="5" class="text-right">TOTAL</td>
    <td class="text-right">${fmtCur(tot.taxable)}</td><td class="text-right">${fmtCur(tot.cgst)}</td>
    <td class="text-right">${fmtCur(tot.sgst)}</td><td class="text-right">${fmtCur(tot.igst)}</td>
    <td class="text-right">${fmtCur(tot.total)}</td><td colspan="2"></td>
  </tr>` : '<tr><td colspan="12" class="text-center" style="padding:40px;color:var(--text3)">No data</td></tr>';
}
function deletePurchRow(id) { if(!confirm('Delete?'))return; set(STORAGE.purchaseData,get(STORAGE.purchaseData,[]).filter(r=>r.id!==id)); loadPurchView(); }
function exportPurchExcel() {
  const data = get(STORAGE.purchaseData,[]);
  const rows=[['Date','Invoice No','Supplier','GSTIN','HSN','Taxable','CGST ITC','SGST ITC','IGST ITC','Total ITC','Eligible']];
  data.forEach(r=>rows.push([r.date,r.invoiceNo,r.supplierName,r.supplierGstin,r.hsn,r.taxableValue,r.cgstItc,r.sgstItc,r.igstItc,r.totalItc,r.itcEligible]));
  exportToExcel(rows,'Purchase_Data');
}

// ===== CREDIT LEDGER =====
function updateClGstin() {
  const sel = document.getElementById('clUploadClient');
  const opt = sel.options[sel.selectedIndex];
  document.getElementById('clUploadGstin').value = opt.dataset?.gstin||'';
}

async function processClFile(e) {
  const file = e.target.files[0]; if(!file)return;
  let rows = await readExcelFile(file);
  while (rows.length && rows[0].every(c => c === null || c === undefined || String(c).trim() === '')) rows.shift();
  if (rows.length) { const bc=[]; for(let ci=rows[0].length-1;ci>=0;ci--){if(rows.every(r=>r[ci]===null||r[ci]===undefined||String(r[ci]).trim()===''))bc.push(ci);} if(bc.length) rows=rows.map(r=>r.filter((_,i)=>!bc.includes(i))); }
  clUploadRows = rows;
  showUploadPreview('clUploadPreview', rows, 'clUploadActions');
}

async function uploadCreditLedger() {
  const sel = document.getElementById('clUploadClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return showToast('Select client','warning');
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  showLoader();
  const headers = clUploadRows[0]||[];
  const mapped = clUploadRows.slice(1).map(row=>{
    const obj={}; headers.forEach((h,i)=>obj[h]=row[i]);
    return {
      date:obj.Date||obj.date||'', description:obj.Description||obj.description||'',
      igstCredit:parseFloat(obj['IGST Credit']||obj.igstCredit||0),
      cgstCredit:parseFloat(obj['CGST Credit']||obj.cgstCredit||0),
      sgstCredit:parseFloat(obj['SGST Credit']||obj.sgstCredit||0),
      cessCredit:parseFloat(obj['CESS Credit']||0),
      igstDebit:parseFloat(obj['IGST Debit']||obj.igstDebit||0),
      cgstDebit:parseFloat(obj['CGST Debit']||obj.cgstDebit||0),
      sgstDebit:parseFloat(obj['SGST Debit']||obj.sgstDebit||0),
      cessDebit:parseFloat(obj['CESS Debit']||0),
      balIgst:parseFloat(obj['Balance IGST']||obj.balIgst||0),
      balCgst:parseFloat(obj['Balance CGST']||obj.balCgst||0),
      balSgst:parseFloat(obj['Balance SGST']||obj.balSgst||0),
      balCess:parseFloat(obj['Balance CESS']||0),
      transType:obj['Transaction Type']||obj.transType||'',
      reference:obj.Reference||obj.reference||'',
      clientGstin:client?.gstin||'', clientName:client?.clientName||''
    };
  });
  let existing = get(STORAGE.creditLedger,[]);
  mapped.forEach(r=>{r.id=uid();existing.push(r);});
  set(STORAGE.creditLedger, existing);
  try { await callApi('bulkSyncCreditLedger',{clientGstin:client?.gstin,clientName:client?.clientName,rows:mapped}); showToast(`${mapped.length} rows uploaded`); }
  catch(e) { showToast(`${mapped.length} rows saved locally`,'warning'); }
  hideLoader(); clearClUpload();
}

function clearClUpload() { clUploadRows=[]; document.getElementById('clUploadPreview').innerHTML=''; document.getElementById('clUploadActions').classList.add('hidden'); document.getElementById('clFileInput').value=''; }

function saveClManual() {
  const sel = document.getElementById('clManualClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return showToast('Select client','warning');
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  const r = {
    id:uid(), clientGstin:client?.gstin||'', clientName:client?.clientName||'',
    date:document.getElementById('clManualDate').value,
    description:document.getElementById('clManualDesc').value,
    transType:document.getElementById('clManualType').value,
    reference:document.getElementById('clManualRef').value,
    igstCredit:parseFloat(document.getElementById('clManualIgstCr').value)||0,
    cgstCredit:parseFloat(document.getElementById('clManualCgstCr').value)||0,
    sgstCredit:parseFloat(document.getElementById('clManualSgstCr').value)||0,
    igstDebit:parseFloat(document.getElementById('clManualIgstDr').value)||0,
    cgstDebit:parseFloat(document.getElementById('clManualCgstDr').value)||0,
    sgstDebit:parseFloat(document.getElementById('clManualSgstDr').value)||0,
    balIgst:parseFloat(document.getElementById('clManualBalIgst').value)||0,
    balCgst:parseFloat(document.getElementById('clManualBalCgst').value)||0,
    balSgst:parseFloat(document.getElementById('clManualBalSgst').value)||0,
  };
  let data = get(STORAGE.creditLedger,[]);
  data.push(r);
  set(STORAGE.creditLedger, data);
  showToast('Credit ledger entry saved');
  loadClView();
}

function loadClView() {
  const gstin = document.getElementById('clViewClient').value;
  let data = get(STORAGE.creditLedger,[]);
  if (gstin) data = data.filter(r=>r.clientGstin===gstin);
  
  // Balance summary
  if (data.length) {
    const last = data[data.length-1];
    document.getElementById('clBalanceSummary').innerHTML = `
      <div class="report-summary-grid">
        <div class="report-stat rs-green"><div class="rs-label">Balance IGST</div><div class="rs-value">${fmtCur(last.balIgst||0)}</div></div>
        <div class="report-stat rs-green"><div class="rs-label">Balance CGST</div><div class="rs-value">${fmtCur(last.balCgst||0)}</div></div>
        <div class="report-stat rs-green"><div class="rs-label">Balance SGST</div><div class="rs-value">${fmtCur(last.balSgst||0)}</div></div>
        <div class="report-stat rs-accent"><div class="rs-label">Total ITC Balance</div><div class="rs-value">${fmtCur((last.balIgst||0)+(last.balCgst||0)+(last.balSgst||0))}</div></div>
      </div>`;
  }
  
  const tbody = document.getElementById('clViewBody');
  tbody.innerHTML = data.length ? data.map(r=>`
    <tr>
      <td>${r.date||'-'}</td><td>${r.description||'-'}</td>
      <td><span class="badge badge-${r.transType==='Credit'?'green':'red'}">${r.transType||'-'}</span></td>
      <td class="text-right color-green">${fmtCur(r.igstCredit)}</td>
      <td class="text-right color-green">${fmtCur(r.cgstCredit)}</td>
      <td class="text-right color-green">${fmtCur(r.sgstCredit)}</td>
      <td class="text-right color-red">${fmtCur(r.igstDebit)}</td>
      <td class="text-right color-red">${fmtCur(r.cgstDebit)}</td>
      <td class="text-right color-red">${fmtCur(r.sgstDebit)}</td>
      <td class="text-right fw-700">${fmtCur(r.balIgst)}</td>
      <td class="text-right fw-700">${fmtCur(r.balCgst)}</td>
      <td class="text-right fw-700">${fmtCur(r.balSgst)}</td>
      <td><button class="btn btn-danger btn-sm btn-icon" onclick="deleteClRow('${r.id}')"><i class="fas fa-trash"></i></button></td>
    </tr>`).join('') : '<tr><td colspan="13" class="text-center" style="padding:40px;color:var(--text3)">No data</td></tr>';
}

function deleteClRow(id) { if(!confirm('Delete?'))return; set(STORAGE.creditLedger,get(STORAGE.creditLedger,[]).filter(r=>r.id!==id)); loadClView(); }
function exportClExcel() {
  const data = get(STORAGE.creditLedger,[]);
  const rows=[['Date','Description','Type','IGST Cr','CGST Cr','SGST Cr','IGST Dr','CGST Dr','SGST Dr','Bal IGST','Bal CGST','Bal SGST','Reference']];
  data.forEach(r=>rows.push([r.date,r.description,r.transType,r.igstCredit,r.cgstCredit,r.sgstCredit,r.igstDebit,r.cgstDebit,r.sgstDebit,r.balIgst,r.balCgst,r.balSgst,r.reference]));
  exportToExcel(rows,'Credit_Ledger');
}

// ===== CASH LEDGER =====
function updateCashGstin() {
  const sel = document.getElementById('cashUploadClient');
  const opt = sel.options[sel.selectedIndex];
  document.getElementById('cashUploadGstin').value = opt.dataset?.gstin||'';
}

async function processCashFile(e) {
  const file = e.target.files[0]; if(!file)return;
  let rows = await readExcelFile(file);
  while (rows.length && rows[0].every(c => c === null || c === undefined || String(c).trim() === '')) rows.shift();
  if (rows.length) { const bc=[]; for(let ci=rows[0].length-1;ci>=0;ci--){if(rows.every(r=>r[ci]===null||r[ci]===undefined||String(r[ci]).trim()===''))bc.push(ci);} if(bc.length) rows=rows.map(r=>r.filter((_,i)=>!bc.includes(i))); }
  cashUploadRows = rows;
  showUploadPreview('cashUploadPreview', rows, 'cashUploadActions');
}

async function uploadCashLedger() {
  const sel = document.getElementById('cashUploadClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return showToast('Select client','warning');
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  showLoader();
  const headers = cashUploadRows[0]||[];
  const mapped = cashUploadRows.slice(1).map(row=>{
    const obj={}; headers.forEach((h,i)=>obj[h]=row[i]);
    return {
      date:obj.Date||obj.date||'', description:obj.Description||obj.description||'',
      igstCredit:parseFloat(obj['IGST Credit']||0), cgstCredit:parseFloat(obj['CGST Credit']||0),
      sgstCredit:parseFloat(obj['SGST Credit']||0), cessCredit:parseFloat(obj['CESS Credit']||0),
      igstDebit:parseFloat(obj['IGST Debit']||0), cgstDebit:parseFloat(obj['CGST Debit']||0),
      sgstDebit:parseFloat(obj['SGST Debit']||0), cessDebit:parseFloat(obj['CESS Debit']||0),
      balIgst:parseFloat(obj['Balance IGST']||0), balCgst:parseFloat(obj['Balance CGST']||0),
      balSgst:parseFloat(obj['Balance SGST']||0), balCess:parseFloat(obj['Balance CESS']||0),
      cin:obj.CIN||obj['CIN/Reference']||'', bank:obj.Bank||obj.bank||'',
      clientGstin:client?.gstin||'', clientName:client?.clientName||''
    };
  });
  let existing = get(STORAGE.cashLedger,[]);
  mapped.forEach(r=>{r.id=uid();existing.push(r);});
  set(STORAGE.cashLedger, existing);
  try { await callApi('bulkSyncCashLedger',{clientGstin:client?.gstin,clientName:client?.clientName,rows:mapped}); showToast(`${mapped.length} rows uploaded`); }
  catch(e) { showToast(`${mapped.length} rows saved locally`,'warning'); }
  hideLoader(); clearCashUpload();
}

function clearCashUpload() { cashUploadRows=[]; document.getElementById('cashUploadPreview').innerHTML=''; document.getElementById('cashUploadActions').classList.add('hidden'); document.getElementById('cashFileInput').value=''; }

function saveCashManual() {
  const sel = document.getElementById('cashManualClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return showToast('Select client','warning');
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  const r = {
    id:uid(), clientGstin:client?.gstin||'', clientName:client?.clientName||'',
    date:document.getElementById('cashManualDate').value,
    description:document.getElementById('cashManualDesc').value,
    cin:document.getElementById('cashManualCin').value,
    bank:document.getElementById('cashManualBank').value,
    igstCredit:parseFloat(document.getElementById('cashManualIgstCr').value)||0,
    cgstCredit:parseFloat(document.getElementById('cashManualCgstCr').value)||0,
    sgstCredit:parseFloat(document.getElementById('cashManualSgstCr').value)||0,
    igstDebit:parseFloat(document.getElementById('cashManualIgstDr').value)||0,
    cgstDebit:parseFloat(document.getElementById('cashManualCgstDr').value)||0,
    sgstDebit:parseFloat(document.getElementById('cashManualSgstDr').value)||0,
    balIgst:parseFloat(document.getElementById('cashManualBalIgst').value)||0,
    balCgst:parseFloat(document.getElementById('cashManualBalCgst').value)||0,
    balSgst:parseFloat(document.getElementById('cashManualBalSgst').value)||0,
  };
  let data = get(STORAGE.cashLedger,[]);
  data.push(r);
  set(STORAGE.cashLedger, data);
  showToast('Cash ledger entry saved');
  loadCashView();
}

function loadCashView() {
  const gstin = document.getElementById('cashViewClient').value;
  let data = get(STORAGE.cashLedger,[]);
  if (gstin) data = data.filter(r=>r.clientGstin===gstin);
  
  if (data.length) {
    const last = data[data.length-1];
    document.getElementById('cashBalanceSummary').innerHTML = `
      <div class="report-summary-grid">
        <div class="report-stat rs-gold"><div class="rs-label">Balance IGST</div><div class="rs-value">${fmtCur(last.balIgst||0)}</div></div>
        <div class="report-stat rs-gold"><div class="rs-label">Balance CGST</div><div class="rs-value">${fmtCur(last.balCgst||0)}</div></div>
        <div class="report-stat rs-gold"><div class="rs-label">Balance SGST</div><div class="rs-value">${fmtCur(last.balSgst||0)}</div></div>
        <div class="report-stat rs-accent"><div class="rs-label">Total Cash Balance</div><div class="rs-value">${fmtCur((last.balIgst||0)+(last.balCgst||0)+(last.balSgst||0))}</div></div>
      </div>`;
  }
  
  const tbody = document.getElementById('cashViewBody');
  tbody.innerHTML = data.length ? data.map(r=>`
    <tr>
      <td>${r.date||'-'}</td><td>${r.description||'-'}</td>
      <td class="text-right color-green">${fmtCur(r.igstCredit)}</td>
      <td class="text-right color-green">${fmtCur(r.cgstCredit)}</td>
      <td class="text-right color-green">${fmtCur(r.sgstCredit)}</td>
      <td class="text-right color-red">${fmtCur(r.igstDebit)}</td>
      <td class="text-right color-red">${fmtCur(r.cgstDebit)}</td>
      <td class="text-right color-red">${fmtCur(r.sgstDebit)}</td>
      <td class="text-right fw-700">${fmtCur(r.balIgst)}</td>
      <td class="text-right fw-700">${fmtCur(r.balCgst)}</td>
      <td class="text-right fw-700">${fmtCur(r.balSgst)}</td>
      <td class="font-mono" style="font-size:11px">${r.cin||'-'}</td>
      <td><button class="btn btn-danger btn-sm btn-icon" onclick="deleteCashRow('${r.id}')"><i class="fas fa-trash"></i></button></td>
    </tr>`).join('') : '<tr><td colspan="13" class="text-center" style="padding:40px;color:var(--text3)">No data</td></tr>';
}
function deleteCashRow(id) { if(!confirm('Delete?'))return; set(STORAGE.cashLedger,get(STORAGE.cashLedger,[]).filter(r=>r.id!==id)); loadCashView(); }

// ===== ITC SETOFF =====
function loadItcBalances() {
  const sel = document.getElementById('itcClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return;
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  if (!client) return;
  
  // Get latest credit ledger balance for this client
  const cl = get(STORAGE.creditLedger,[]).filter(r=>r.clientGstin===client.gstin);
  if (cl.length) {
    const last = cl[cl.length-1];
    const bi = parseFloat(last.balIgst||0), bc = parseFloat(last.balCgst||0), bs = parseFloat(last.balSgst||0);
    document.getElementById('balIgst').textContent = fmtNum(bi);
    document.getElementById('balCgst').textContent = fmtNum(bc);
    document.getElementById('balSgst').textContent = fmtNum(bs);
    document.getElementById('balTotal').textContent = fmtNum(bi+bc+bs);
  }
}

function recalcSetoff() {
  const outI = parseFloat(document.getElementById('outIgst').value)||0;
  const outC = parseFloat(document.getElementById('outCgst').value)||0;
  const outS = parseFloat(document.getElementById('outSgst').value)||0;
  const itcI = parseFloat(document.getElementById('itcIgstUsed').value)||0;
  const itcC = parseFloat(document.getElementById('itcCgstUsed').value)||0;
  const itcS = parseFloat(document.getElementById('itcSgstUsed').value)||0;
  const cashI = Math.max(0,outI-itcI);
  const cashC = Math.max(0,outC-itcC);
  const cashS = Math.max(0,outS-itcS);
  document.getElementById('outTotal').textContent = fmtNum(outI+outC+outS);
  document.getElementById('itcUsedTotal').textContent = fmtNum(itcI+itcC+itcS);
  document.getElementById('cashIgst').textContent = fmtNum(cashI);
  document.getElementById('cashCgst').textContent = fmtNum(cashC);
  document.getElementById('cashSgst').textContent = fmtNum(cashS);
  document.getElementById('cashTotal').textContent = fmtNum(cashI+cashC+cashS);
}

function saveItcSetoff() {
  const sel = document.getElementById('itcClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return showToast('Select client','warning');
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  const month = document.getElementById('itcMonth').value;
  const year = document.getElementById('itcYear').value;
  const outI = parseFloat(document.getElementById('outIgst').value)||0;
  const outC = parseFloat(document.getElementById('outCgst').value)||0;
  const outS = parseFloat(document.getElementById('outSgst').value)||0;
  const itcI = parseFloat(document.getElementById('itcIgstUsed').value)||0;
  const itcC = parseFloat(document.getElementById('itcCgstUsed').value)||0;
  const itcS = parseFloat(document.getElementById('itcSgstUsed').value)||0;
  const record = {
    id:'ITC_'+client?.gstin+'_'+month+'_'+year,
    clientGstin:client?.gstin||'', clientName:client?.clientName||'',
    month, year, period:month+'/'+year,
    outputIgst:outI, outputCgst:outC, outputSgst:outS,
    itcIgstUsed:itcI, itcCgstUsed:itcC, itcSgstUsed:itcS,
    cashIgst:Math.max(0,outI-itcI), cashCgst:Math.max(0,outC-itcC), cashSgst:Math.max(0,outS-itcS),
    remarks:document.getElementById('itcRemarks').value,
    createdAt:new Date().toISOString()
  };
  let data = get(STORAGE.itcSetoff,[]);
  const idx = data.findIndex(r=>r.id===record.id);
  if (idx>=0) data[idx]=record; else data.push(record);
  set(STORAGE.itcSetoff, data);
  showToast('ITC Set-off saved');
  syncToSheets('syncItcSetoff', record);
  loadItcHistory();
}

function clearItcForm() {
  ['outIgst','outCgst','outSgst','itcIgstUsed','itcCgstUsed','itcSgstUsed'].forEach(id=>{ const el=document.getElementById(id); if(el) el.value='0'; });
  recalcSetoff();
}

function loadItcHistory() {
  const gstin = document.getElementById('itcHistClient')?.value||'';
  let data = get(STORAGE.itcSetoff,[]);
  if (gstin) { const c = get(STORAGE.gstClients,[]).find(c=>c.id===gstin); if(c) data = data.filter(r=>r.clientGstin===c.gstin); }
  
  const tbody = document.getElementById('itcHistoryBody');
  tbody.innerHTML = data.length ? data.map(r=>`
    <tr>
      <td>${r.clientName}</td><td class="font-mono">${r.clientGstin}</td><td>${r.period}</td>
      <td class="text-right">${fmtCur(r.outputIgst)}</td>
      <td class="text-right">${fmtCur(r.outputCgst)}</td>
      <td class="text-right">${fmtCur(r.outputSgst)}</td>
      <td class="text-right color-green">${fmtCur((r.itcIgstUsed||0)+(r.itcCgstUsed||0)+(r.itcSgstUsed||0))}</td>
      <td class="text-right color-red">${fmtCur((r.cashIgst||0)+(r.cashCgst||0)+(r.cashSgst||0))}</td>
      <td class="text-right fw-700 color-red">${fmtCur((r.outputIgst+r.outputCgst+r.outputSgst)-((r.itcIgstUsed||0)+(r.itcCgstUsed||0)+(r.itcSgstUsed||0)))}</td>
      <td><button class="btn btn-danger btn-sm btn-icon" onclick="deleteItcRecord('${r.id}')"><i class="fas fa-trash"></i></button></td>
    </tr>`).join('') : '<tr><td colspan="10" class="text-center" style="padding:40px;color:var(--text3)">No records</td></tr>';
}

function deleteItcRecord(id) { if(!confirm('Delete?'))return; set(STORAGE.itcSetoff,get(STORAGE.itcSetoff,[]).filter(r=>r.id!==id)); loadItcHistory(); }

function autoLoadItcData() {
  const sel = document.getElementById('itcAutoClient');
  const opt = sel.options[sel.selectedIndex];
  if (!opt.value) return;
  const clients = get(STORAGE.gstClients,[]);
  const client = clients.find(c=>c.id===opt.value);
  const month = document.getElementById('itcAutoMonth').value;
  const year = document.getElementById('itcAutoYear').value;
  
  let sales = get(STORAGE.salesData,[]).filter(r=>{
    const d=new Date(r.date||''); return r.clientGstin===client?.gstin && d.getMonth()===parseInt(month)-1 && d.getFullYear()===parseInt(year);
  });
  let purchases = get(STORAGE.purchaseData,[]).filter(r=>{
    const d=new Date(r.date||''); return r.clientGstin===client?.gstin && d.getMonth()===parseInt(month)-1 && d.getFullYear()===parseInt(year);
  });
  let cl = get(STORAGE.creditLedger,[]).filter(r=>r.clientGstin===client?.gstin);
  
  const outCgst = sales.reduce((s,r)=>s+parseFloat(r.cgst||0),0);
  const outSgst = sales.reduce((s,r)=>s+parseFloat(r.sgst||0),0);
  const outIgst = sales.reduce((s,r)=>s+parseFloat(r.igst||0),0);
  const itcCgst = purchases.filter(r=>r.itcEligible!=='No').reduce((s,r)=>s+parseFloat(r.cgstItc||0),0);
  const itcSgst = purchases.filter(r=>r.itcEligible!=='No').reduce((s,r)=>s+parseFloat(r.sgstItc||0),0);
  const itcIgst = purchases.filter(r=>r.itcEligible!=='No').reduce((s,r)=>s+parseFloat(r.igstItc||0),0);
  let balI=0,balC=0,balS=0;
  if (cl.length) { const last=cl[cl.length-1]; balI=parseFloat(last.balIgst||0); balC=parseFloat(last.balCgst||0); balS=parseFloat(last.balSgst||0); }
  
  document.getElementById('autoItcResult').innerHTML = `
    <div style="background:#f8fafc;border:1px solid var(--border);border-radius:var(--radius);overflow:hidden">
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead><tr><th style="background:var(--primary);color:white;padding:12px 16px;text-align:left">Particulars</th><th style="background:#1e40af;color:white;padding:12px;text-align:right">IGST</th><th style="background:#1e3a5f;color:white;padding:12px;text-align:right">CGST</th><th style="background:#1e3a5f;color:white;padding:12px;text-align:right">SGST</th><th style="background:#374151;color:white;padding:12px;text-align:right">Total</th></tr></thead>
        <tbody>
          <tr style="background:#fef9c3"><td style="padding:10px 16px;font-weight:700">Output GST Liability</td><td class="text-right" style="padding:10px">${fmtCur(outIgst)}</td><td class="text-right" style="padding:10px">${fmtCur(outCgst)}</td><td class="text-right" style="padding:10px">${fmtCur(outSgst)}</td><td class="text-right" style="padding:10px;font-weight:700">${fmtCur(outIgst+outCgst+outSgst)}</td></tr>
          <tr style="background:#f0fdf4"><td style="padding:10px 16px;font-weight:700">ITC Available (from Purchases)</td><td class="text-right" style="padding:10px;color:#166534">${fmtCur(itcIgst)}</td><td class="text-right" style="padding:10px;color:#166534">${fmtCur(itcCgst)}</td><td class="text-right" style="padding:10px;color:#166534">${fmtCur(itcSgst)}</td><td class="text-right" style="padding:10px;font-weight:700;color:#166534">${fmtCur(itcIgst+itcCgst+itcSgst)}</td></tr>
          <tr style="background:#eff6ff"><td style="padding:10px 16px;font-weight:700">Credit Ledger Balance</td><td class="text-right" style="padding:10px">${fmtCur(balI)}</td><td class="text-right" style="padding:10px">${fmtCur(balC)}</td><td class="text-right" style="padding:10px">${fmtCur(balS)}</td><td class="text-right" style="padding:10px;font-weight:700">${fmtCur(balI+balC+balS)}</td></tr>
          <tr style="background:#fef2f2;font-size:14px"><td style="padding:12px 16px;font-weight:800;color:#991b1b">NET CASH PAYABLE</td><td class="text-right" style="padding:12px;font-weight:800;color:#991b1b">${fmtCur(Math.max(0,outIgst-itcIgst-balI))}</td><td class="text-right" style="padding:12px;font-weight:800;color:#991b1b">${fmtCur(Math.max(0,outCgst-itcCgst-balC))}</td><td class="text-right" style="padding:12px;font-weight:800;color:#991b1b">${fmtCur(Math.max(0,outSgst-itcSgst-balS))}</td><td class="text-right" style="padding:12px;font-weight:800;color:#991b1b;font-size:16px">${fmtCur(Math.max(0,outIgst+outCgst+outSgst-itcIgst-itcCgst-itcSgst-balI-balC-balS))}</td></tr>
        </tbody>
      </table>
      <div style="padding:16px;background:white;font-size:12px;color:var(--text2)">
        <strong>Period:</strong> ${month}/${year} | <strong>Client:</strong> ${client?.clientName} | <strong>Sales Invoices:</strong> ${sales.length} | <strong>Purchase Bills:</strong> ${purchases.length}
      </div>
    </div>`;
}

// ===== REPORTS (from Google Sheets) =====
function populateReportFilter() {
  const clients = get(STORAGE.gstClients,[]);
  const el = document.getElementById('reportClient');
  if (el) el.innerHTML = '<option value="">All Clients</option>' + clients.map(c=>`<option value="${c.gstin}">${c.clientName}</option>`).join('');
}

async function loadReport() {
  const clientGstin = document.getElementById('reportClient').value;
  const month = document.getElementById('reportMonth').value;
  const year = document.getElementById('reportYear').value;
  const filter = {clientGstin, month, year};
  
  // Use local data (also could be from sheets)
  loadSalesReport(filter);
  loadPurchReport(filter);
  loadGstr1Report(filter);
  loadGstr3bReport(filter);
  loadItcReport(filter);
}

function loadSalesReport(filter) {
  let data = get(STORAGE.salesData,[]);
  if (filter.clientGstin) data = data.filter(r=>r.clientGstin===filter.clientGstin);
  if (filter.month) data = data.filter(r=>{ const d=new Date(r.date||''); return d.getMonth()===parseInt(filter.month)-1; });
  if (filter.year) data = data.filter(r=>{ const d=new Date(r.date||''); return d.getFullYear()===parseInt(filter.year); });
  
  // Group by period
  const grouped = {};
  data.forEach(r=>{
    const d=new Date(r.date||'');
    const key = `${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
    if (!grouped[key]) grouped[key]={period:key,count:0,taxable:0,cgst:0,sgst:0,igst:0,totalGst:0,total:0};
    grouped[key].count++;
    grouped[key].taxable+=parseFloat(r.taxableValue||r['Taxable Value']||0);
    grouped[key].cgst+=parseFloat(r.cgst||r.CGST||0);
    grouped[key].sgst+=parseFloat(r.sgst||r.SGST||0);
    grouped[key].igst+=parseFloat(r.igst||r.IGST||0);
    grouped[key].totalGst+=parseFloat(r.totalGst||r['Total GST']||0);
    grouped[key].total+=parseFloat(r.taxableValue||0)+parseFloat(r.cgst||0)+parseFloat(r.sgst||0)+parseFloat(r.igst||0);
  });
  
  const rows = Object.values(grouped);
  const totals = rows.reduce((t,r)=>({count:t.count+r.count,taxable:t.taxable+r.taxable,cgst:t.cgst+r.cgst,sgst:t.sgst+r.sgst,igst:t.igst+r.igst,totalGst:t.totalGst+r.totalGst,total:t.total+r.total}),{count:0,taxable:0,cgst:0,sgst:0,igst:0,totalGst:0,total:0});
  
  document.getElementById('salesReportSummary').innerHTML = `
    <div class="report-stat rs-accent"><div class="rs-label">Total Invoices</div><div class="rs-value">${totals.count}</div></div>
    <div class="report-stat rs-accent"><div class="rs-label">Taxable Value</div><div class="rs-value">${fmtCur(totals.taxable)}</div></div>
    <div class="report-stat rs-green"><div class="rs-label">Total GST</div><div class="rs-value">${fmtCur(totals.totalGst)}</div></div>
    <div class="report-stat rs-gold"><div class="rs-label">Invoice Value</div><div class="rs-value">${fmtCur(totals.total)}</div></div>`;
  
  document.getElementById('salesReportBody').innerHTML = rows.length ? rows.map(r=>`
    <tr><td>${r.period}</td><td class="text-right">${r.count}</td>
    <td class="text-right">${fmtCur(r.taxable)}</td><td class="text-right">${fmtCur(r.cgst)}</td>
    <td class="text-right">${fmtCur(r.sgst)}</td><td class="text-right">${fmtCur(r.igst)}</td>
    <td class="text-right"><strong>${fmtCur(r.totalGst)}</strong></td>
    <td class="text-right fw-700">${fmtCur(r.total)}</td></tr>`).join('') + 
    `<tr style="background:#f0f9ff;font-weight:700"><td>TOTAL</td><td class="text-right">${totals.count}</td><td class="text-right">${fmtCur(totals.taxable)}</td><td class="text-right">${fmtCur(totals.cgst)}</td><td class="text-right">${fmtCur(totals.sgst)}</td><td class="text-right">${fmtCur(totals.igst)}</td><td class="text-right">${fmtCur(totals.totalGst)}</td><td class="text-right">${fmtCur(totals.total)}</td></tr>`
    : '<tr><td colspan="8" class="text-center" style="padding:40px;color:var(--text3)">No sales data</td></tr>';
}

function loadPurchReport(filter) {
  let data = get(STORAGE.purchaseData,[]);
  if (filter.clientGstin) data = data.filter(r=>r.clientGstin===filter.clientGstin);
  const grouped = {};
  data.forEach(r=>{
    const d=new Date(r.date||'');
    const key=`${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
    if (!grouped[key]) grouped[key]={period:key,count:0,taxable:0,cgst:0,sgst:0,igst:0,total:0};
    grouped[key].count++; grouped[key].taxable+=parseFloat(r.taxableValue||0);
    grouped[key].cgst+=parseFloat(r.cgstItc||0); grouped[key].sgst+=parseFloat(r.sgstItc||0);
    grouped[key].igst+=parseFloat(r.igstItc||0); grouped[key].total+=parseFloat(r.totalItc||0);
  });
  const rows = Object.values(grouped);
  const t = rows.reduce((tot,r)=>({count:tot.count+r.count,taxable:tot.taxable+r.taxable,cgst:tot.cgst+r.cgst,sgst:tot.sgst+r.sgst,igst:tot.igst+r.igst,total:tot.total+r.total}),{count:0,taxable:0,cgst:0,sgst:0,igst:0,total:0});
  
  document.getElementById('purchReportSummary').innerHTML = `
    <div class="report-stat rs-purple"><div class="rs-label">Total Bills</div><div class="rs-value">${t.count}</div></div>
    <div class="report-stat rs-purple"><div class="rs-label">Taxable Value</div><div class="rs-value">${fmtCur(t.taxable)}</div></div>
    <div class="report-stat rs-green"><div class="rs-label">Total ITC</div><div class="rs-value">${fmtCur(t.total)}</div></div>`;
  
  document.getElementById('purchReportBody').innerHTML = rows.length ? rows.map(r=>`
    <tr><td>${r.period}</td><td class="text-right">${r.count}</td>
    <td class="text-right">${fmtCur(r.taxable)}</td><td class="text-right">${fmtCur(r.cgst)}</td>
    <td class="text-right">${fmtCur(r.sgst)}</td><td class="text-right">${fmtCur(r.igst)}</td>
    <td class="text-right fw-700 color-green">${fmtCur(r.total)}</td></tr>`).join('') : '<tr><td colspan="7" class="text-center" style="padding:40px;color:var(--text3)">No purchase data</td></tr>';
}

function loadGstr1Report(filter) {
  let data = get(STORAGE.salesData,[]);
  if (filter.clientGstin) data = data.filter(r=>r.clientGstin===filter.clientGstin);
  const b2b = data.filter(r=>(r.invoiceType||r['Invoice Type'])==='B2B');
  const b2cs = data.filter(r=>(r.invoiceType||r['Invoice Type'])==='B2CS');
  const b2cl = data.filter(r=>(r.invoiceType||r['Invoice Type'])==='B2CL');
  const sum = arr=>arr.reduce((t,r)=>({taxable:t.taxable+parseFloat(r.taxableValue||0),igst:t.igst+parseFloat(r.igst||0),cgst:t.cgst+parseFloat(r.cgst||0),sgst:t.sgst+parseFloat(r.sgst||0)}),{taxable:0,igst:0,cgst:0,sgst:0});
  const mkRow = (label,arr)=>{ const s=sum(arr); return `<tr><td>${label}</td><td class="text-right">${arr.length}</td><td class="text-right">${fmtCur(s.taxable)}</td><td class="text-right">${fmtCur(s.igst)}</td><td class="text-right">${fmtCur(s.cgst)}</td><td class="text-right">${fmtCur(s.sgst)}</td><td class="text-right fw-700">${fmtCur(s.taxable+s.igst+s.cgst+s.sgst)}</td></tr>`; };
  const allS = sum(data);
  document.getElementById('gstr1ReportContent').innerHTML = `
    <table style="width:100%;border-collapse:collapse">
      <thead><tr><th style="background:var(--primary);color:white;padding:10px 14px;text-align:left">Category</th><th style="background:var(--primary);color:white;padding:10px;text-align:right">Count</th><th style="background:var(--primary);color:white;padding:10px;text-align:right">Taxable</th><th style="background:#1e40af;color:white;padding:10px;text-align:right">IGST</th><th style="background:#1e3a5f;color:white;padding:10px;text-align:right">CGST</th><th style="background:#1e3a5f;color:white;padding:10px;text-align:right">SGST</th><th style="background:var(--primary);color:white;padding:10px;text-align:right">Total</th></tr></thead>
      <tbody>
        ${mkRow('B2B - Taxable (Inter-State & Intra-State)',b2b)}
        ${mkRow('B2CS - Small Consumer (Intra-State)',b2cs)}
        ${mkRow('B2CL - Large Consumer (Inter-State)',b2cl)}
        <tr style="background:#f0f9ff;font-weight:700"><td>GRAND TOTAL</td><td class="text-right">${data.length}</td><td class="text-right">${fmtCur(allS.taxable)}</td><td class="text-right">${fmtCur(allS.igst)}</td><td class="text-right">${fmtCur(allS.cgst)}</td><td class="text-right">${fmtCur(allS.sgst)}</td><td class="text-right">${fmtCur(allS.taxable+allS.igst+allS.cgst+allS.sgst)}</td></tr>
      </tbody>
    </table>`;
}

function loadGstr3bReport(filter) {
  let sales = get(STORAGE.salesData,[]);
  let purchases = get(STORAGE.purchaseData,[]);
  let cl = get(STORAGE.creditLedger,[]);
  
  if (filter.clientGstin) { sales=sales.filter(r=>r.clientGstin===filter.clientGstin); purchases=purchases.filter(r=>r.clientGstin===filter.clientGstin); cl=cl.filter(r=>r.clientGstin===filter.clientGstin); }
  
  const outIgst=sales.reduce((s,r)=>s+parseFloat(r.igst||0),0);
  const outCgst=sales.reduce((s,r)=>s+parseFloat(r.cgst||0),0);
  const outSgst=sales.reduce((s,r)=>s+parseFloat(r.sgst||0),0);
  const itcIgst=purchases.filter(r=>r.itcEligible!=='No').reduce((s,r)=>s+parseFloat(r.igstItc||0),0);
  const itcCgst=purchases.filter(r=>r.itcEligible!=='No').reduce((s,r)=>s+parseFloat(r.cgstItc||0),0);
  const itcSgst=purchases.filter(r=>r.itcEligible!=='No').reduce((s,r)=>s+parseFloat(r.sgstItc||0),0);
  let balI=0,balC=0,balS=0;
  if (cl.length) { const last=cl[cl.length-1]; balI=parseFloat(last.balIgst||0); balC=parseFloat(last.balCgst||0); balS=parseFloat(last.balSgst||0); }
  
  const payI=Math.max(0,outIgst-itcIgst-balI);
  const payC=Math.max(0,outCgst-itcCgst-balC);
  const payS=Math.max(0,outSgst-itcSgst-balS);
  
  const mkRow = (label, i, c, s, style='') => `<tr style="${style}"><td style="padding:10px 16px;font-weight:${style?'800':'600'}">${label}</td><td class="text-right" style="padding:10px">${fmtCur(i)}</td><td class="text-right" style="padding:10px">${fmtCur(c)}</td><td class="text-right" style="padding:10px">${fmtCur(s)}</td><td class="text-right" style="padding:10px;font-weight:700">${fmtCur(i+c+s)}</td></tr>`;
  
  document.getElementById('gstr3bReportContent').innerHTML = `
    <table style="width:100%;border-collapse:collapse">
      <thead><tr><th style="background:var(--primary);color:white;padding:12px 16px;text-align:left">Particulars</th><th style="background:#1e40af;color:white;padding:12px;text-align:right">IGST (₹)</th><th style="background:#1e3a5f;color:white;padding:12px;text-align:right">CGST (₹)</th><th style="background:#1e3a5f;color:white;padding:12px;text-align:right">SGST (₹)</th><th style="background:#374151;color:white;padding:12px;text-align:right">Total (₹)</th></tr></thead>
      <tbody>
        ${mkRow('3.1 Output GST Liability',outIgst,outCgst,outSgst,'background:#fef9c3')}
        ${mkRow('4. ITC Available (Purchases)',itcIgst,itcCgst,itcSgst,'background:#f0fdf4')}
        ${mkRow('ITC from Credit Ledger Balance',balI,balC,balS,'background:#eff6ff')}
        ${mkRow('NET TAX PAYABLE (Cash)',payI,payC,payS,'background:#fef2f2;color:#991b1b;font-size:14px')}
      </tbody>
    </table>
    <div style="margin-top:16px;padding:14px;background:#f8fafc;border-radius:8px;font-size:12px;color:var(--text2)">
      <strong>Note:</strong> This is a summary for GSTR-3B filing. Please verify with actual GSTR-2B data from portal before filing.
    </div>`;
}

function loadItcReport(filter) {
  let cl = get(STORAGE.creditLedger,[]);
  if (filter.clientGstin) cl = cl.filter(r=>r.clientGstin===filter.clientGstin);
  
  const totalCredit = {igst:0,cgst:0,sgst:0};
  const totalDebit = {igst:0,cgst:0,sgst:0};
  cl.forEach(r=>{ totalCredit.igst+=parseFloat(r.igstCredit||0); totalCredit.cgst+=parseFloat(r.cgstCredit||0); totalCredit.sgst+=parseFloat(r.sgstCredit||0); totalDebit.igst+=parseFloat(r.igstDebit||0); totalDebit.cgst+=parseFloat(r.cgstDebit||0); totalDebit.sgst+=parseFloat(r.sgstDebit||0); });
  
  const last = cl[cl.length-1]||{};
  document.getElementById('itcReportContent').innerHTML = `
    <div class="report-summary-grid">
      <div class="report-stat rs-green"><div class="rs-label">Total ITC Credits</div><div class="rs-value">${fmtCur(totalCredit.igst+totalCredit.cgst+totalCredit.sgst)}</div></div>
      <div class="report-stat rs-red"><div class="rs-label">Total ITC Utilised</div><div class="rs-value">${fmtCur(totalDebit.igst+totalDebit.cgst+totalDebit.sgst)}</div></div>
      <div class="report-stat rs-accent"><div class="rs-label">Balance IGST</div><div class="rs-value">${fmtCur(last.balIgst||0)}</div></div>
      <div class="report-stat rs-accent"><div class="rs-label">Balance CGST</div><div class="rs-value">${fmtCur(last.balCgst||0)}</div></div>
      <div class="report-stat rs-accent"><div class="rs-label">Balance SGST</div><div class="rs-value">${fmtCur(last.balSgst||0)}</div></div>
      <div class="report-stat rs-gold"><div class="rs-label">Net Balance</div><div class="rs-value">${fmtCur((last.balIgst||0)+(last.balCgst||0)+(last.balSgst||0))}</div></div>
    </div>`;
}

function exportReportExcel() { showToast('Use individual Export buttons in each tab', 'warning'); }

// ===== CUSTOMERS =====
function openCustomerModal(id=null) {
  document.getElementById('editCustId').value = id||'';
  document.getElementById('custModalTitle').textContent = id ? 'Edit Customer' : 'Add Customer';
  if (id) {
    const c = get(STORAGE.customers,[]).find(c=>c.id===id);
    if (c) { document.getElementById('custName').value=c.name; document.getElementById('custGstin').value=c.gstin||''; document.getElementById('custPhone').value=c.phone||''; document.getElementById('custEmail').value=c.email||''; document.getElementById('custAddr').value=c.address||''; document.getElementById('custType').value=c.type||'B2B'; }
  } else {
    ['custName','custGstin','custPhone','custEmail','custAddr'].forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
  }
  openModal('customerModal');
}

function saveCustomer() {
  const name = document.getElementById('custName').value.trim();
  if (!name) return showToast('Name required','warning');
  const id = document.getElementById('editCustId').value;
  const customer = { id:id||uid(), name, gstin:document.getElementById('custGstin').value.toUpperCase(), phone:document.getElementById('custPhone').value, email:document.getElementById('custEmail').value, state:document.getElementById('custState').value, address:document.getElementById('custAddr').value, type:document.getElementById('custType').value, createdAt:new Date().toISOString() };
  let custs = get(STORAGE.customers,[]);
  const idx = custs.findIndex(c=>c.id===customer.id);
  if (idx>=0) custs[idx]=customer; else custs.push(customer);
  set(STORAGE.customers, custs);
  closeModal('customerModal');
  renderCustomers();
  showToast('Customer saved');
  syncToSheets('syncCustomer', customer);
}

function renderCustomers() {
  let c = get(STORAGE.customers,[]);
  const s = (document.getElementById('custSearch')?.value||'').toLowerCase();
  if (s) c = c.filter(cu=>(cu.name+cu.gstin).toLowerCase().includes(s));
  const tbody = document.getElementById('customersBody');
  tbody.innerHTML = c.length ? c.map((cu,i)=>`<tr><td>${i+1}</td><td><strong>${cu.name}</strong></td><td class="font-mono">${cu.gstin||'-'}</td><td>${cu.state||'-'}</td><td>${cu.phone||'-'}</td><td><span class="badge badge-blue">${cu.type||'B2B'}</span></td><td><div class="table-actions"><button class="btn btn-outline btn-sm btn-icon" onclick="openCustomerModal('${cu.id}')"><i class="fas fa-edit"></i></button><button class="btn btn-danger btn-sm btn-icon" onclick="deleteCust('${cu.id}')"><i class="fas fa-trash"></i></button></div></td></tr>`).join('') : '<tr><td colspan="7" class="text-center" style="padding:40px;color:var(--text3)">No customers</td></tr>';
}

function filterCustomers() { renderCustomers(); }
function deleteCust(id) { if(!confirm('Delete?'))return; set(STORAGE.customers,get(STORAGE.customers,[]).filter(c=>c.id!==id)); renderCustomers(); }

// ===== PRODUCTS =====
function openProductModal(id=null) {
  document.getElementById('editProdId').value = id||'';
  document.getElementById('prodModalTitle').textContent = id ? 'Edit Product' : 'Add Product';
  if (id) {
    const p = get(STORAGE.products,[]).find(p=>p.id===id);
    if (p) { document.getElementById('prodName').value=p.name; document.getElementById('prodHsn').value=p.hsn||''; document.getElementById('prodUnit').value=p.unit||'Nos'; document.getElementById('prodRate').value=p.rate||0; document.getElementById('prodGst').value=p.gstRate||18; document.getElementById('prodDesc').value=p.description||''; }
  } else {
    ['prodName','prodHsn','prodDesc'].forEach(id=>{ const el=document.getElementById(id); if(el) el.value=''; });
    document.getElementById('prodRate').value='0';
  }
  openModal('productModal');
}

function saveProduct() {
  const name = document.getElementById('prodName').value.trim();
  if (!name) return showToast('Name required','warning');
  const id = document.getElementById('editProdId').value;
  const p = { id:id||uid(), name, hsn:document.getElementById('prodHsn').value, unit:document.getElementById('prodUnit').value, rate:parseFloat(document.getElementById('prodRate').value)||0, gstRate:parseFloat(document.getElementById('prodGst').value)||18, description:document.getElementById('prodDesc').value, createdAt:new Date().toISOString() };
  let prods = get(STORAGE.products,[]);
  const idx = prods.findIndex(p2=>p2.id===p.id);
  if (idx>=0) prods[idx]=p; else prods.push(p);
  set(STORAGE.products, prods);
  closeModal('productModal');
  renderProducts();
  showToast('Product saved');
  syncToSheets('syncProduct', p);
}

function renderProducts() {
  const prods = get(STORAGE.products,[]);
  const tbody = document.getElementById('productsBody');
  tbody.innerHTML = prods.length ? prods.map((p,i)=>`<tr><td>${i+1}</td><td><strong>${p.name}</strong><br><small style="color:var(--text2)">${p.description||''}</small></td><td class="font-mono">${p.hsn||'-'}</td><td>${p.unit}</td><td class="text-right">${fmtCur(p.rate)}</td><td><span class="badge badge-blue">${p.gstRate}%</span></td><td><div class="table-actions"><button class="btn btn-outline btn-sm btn-icon" onclick="openProductModal('${p.id}')"><i class="fas fa-edit"></i></button><button class="btn btn-danger btn-sm btn-icon" onclick="deleteProd('${p.id}')"><i class="fas fa-trash"></i></button></div></td></tr>`).join('') : '<tr><td colspan="7" class="text-center" style="padding:40px;color:var(--text3)">No products</td></tr>';
}

function deleteProd(id) { if(!confirm('Delete?'))return; set(STORAGE.products,get(STORAGE.products,[]).filter(p=>p.id!==id)); renderProducts(); }

// ===== EXPENSES / RECEIPTS / PAYMENTS =====
function calcExpGst() {
  const amt = parseFloat(document.getElementById('expAmt').value)||0;
  const rate = parseFloat(document.getElementById('expGstRate').value)||0;
  const gst = amt*rate/100;
  document.getElementById('expGstAmt').value = gst.toFixed(2);
  document.getElementById('expTotal').value = (amt+gst).toFixed(2);
}

function openExpenseModal() {
  const cu = get(STORAGE.currentUser);
  if (!hasPermission(cu, 'perm_expenses_create')) { showToast('No permission to create expenses','error'); return; }
  document.getElementById('expDate').value=new Date().toISOString().split('T')[0]; openModal('expenseModal');
}
function saveExpense() {
  const e = { id:uid(), voucherNo:'EXP-'+Date.now(), date:document.getElementById('expDate').value, category:document.getElementById('expCat').value, vendor:document.getElementById('expVendor').value, amount:parseFloat(document.getElementById('expAmt').value)||0, gstRate:parseFloat(document.getElementById('expGstRate').value)||0, gstAmount:parseFloat(document.getElementById('expGstAmt').value)||0, total:parseFloat(document.getElementById('expTotal').value)||0, paymentMethod:document.getElementById('expMethod').value, description:document.getElementById('expDesc').value, createdBy:get(STORAGE.currentUser)?.name||'' };
  let data = get(STORAGE.expenses,[]); data.push(e); set(STORAGE.expenses, data);
  closeModal('expenseModal'); renderExpenses(); showToast('Expense saved'); syncToSheets('syncExpense', e);
}
function renderExpenses() {
  const data = get(STORAGE.expenses,[]);
  const cu = get(STORAGE.currentUser);
  const canDelete = hasPermission(cu, 'perm_expenses_delete');
  const canCreate = hasPermission(cu, 'perm_expenses_create');
  // Hide/show Add Expense button
  const createBtn = document.querySelector('#page-expenses .btn-primary[onclick*="openExpenseModal"]');
  if (createBtn) createBtn.style.display = canCreate ? '' : 'none';
  const tbody = document.getElementById('expensesBody');
  tbody.innerHTML = data.length ? data.map(e=>`<tr><td>${e.voucherNo}</td><td>${e.date}</td><td>${e.category}</td><td>${e.vendor}</td><td class="text-right">${fmtCur(e.amount)}</td><td class="text-right">${fmtCur(e.gstAmount)}</td><td class="text-right fw-700">${fmtCur(e.total)}</td><td>${canDelete ? `<button class="btn btn-danger btn-sm btn-icon" onclick="deleteExp('${e.id}')"><i class="fas fa-trash"></i></button>` : ''}</td></tr>`).join('') : '<tr><td colspan="8" class="text-center" style="padding:40px;color:var(--text3)">No expenses</td></tr>';
}
function deleteExp(id) {
  const cu = get(STORAGE.currentUser);
  if (!hasPermission(cu, 'perm_expenses_delete')) { showToast('No permission to delete expenses','error'); return; }
  if(!confirm('Delete?'))return; set(STORAGE.expenses,get(STORAGE.expenses,[]).filter(e=>e.id!==id)); renderExpenses();
}

function openReceiptModal() {
  const cu = get(STORAGE.currentUser);
  if (!hasPermission(cu, 'perm_receipts_create')) { showToast('No permission to create receipts','error'); return; }
  document.getElementById('recDate').value=new Date().toISOString().split('T')[0]; openModal('receiptModal');
}
function saveReceipt() {
  const r = { id:uid(), receiptNo:'REC-'+Date.now(), date:document.getElementById('recDate').value, customerName:document.getElementById('recCust').value, invoiceNo:document.getElementById('recInvNo').value, amount:parseFloat(document.getElementById('recAmt').value)||0, paymentMethod:document.getElementById('recMethod').value, bankRef:document.getElementById('recRef').value, notes:document.getElementById('recNotes').value, createdBy:get(STORAGE.currentUser)?.name||'' };
  let data = get(STORAGE.receipts,[]); data.push(r); set(STORAGE.receipts, data);
  closeModal('receiptModal'); renderReceipts(); showToast('Receipt saved'); syncToSheets('syncReceipt', r);
}
function renderReceipts() {
  const data = get(STORAGE.receipts,[]);
  const cu = get(STORAGE.currentUser);
  const canDelete = hasPermission(cu, 'perm_receipts_delete');
  const canCreate = hasPermission(cu, 'perm_receipts_create');
  // Hide/show Add Receipt button
  const createBtn = document.querySelector('#page-receipts .btn-primary[onclick*="openReceiptModal"]');
  if (createBtn) createBtn.style.display = canCreate ? '' : 'none';
  const tbody = document.getElementById('receiptsBody');
  tbody.innerHTML = data.length ? data.map(r=>`<tr><td>${r.receiptNo}</td><td>${r.date}</td><td>${r.customerName}</td><td>${r.invoiceNo||'-'}</td><td class="text-right fw-700">${fmtCur(r.amount)}</td><td>${r.paymentMethod}</td><td>${canDelete ? `<button class="btn btn-danger btn-sm btn-icon" onclick="deleteRec('${r.id}')"><i class="fas fa-trash"></i></button>` : ''}</td></tr>`).join('') : '<tr><td colspan="7" class="text-center" style="padding:40px;color:var(--text3)">No receipts</td></tr>';
}
function deleteRec(id) {
  const cu = get(STORAGE.currentUser);
  if (!hasPermission(cu, 'perm_receipts_delete')) { showToast('No permission to delete receipts','error'); return; }
  if(!confirm('Delete?'))return; set(STORAGE.receipts,get(STORAGE.receipts,[]).filter(r=>r.id!==id)); renderReceipts();
}

function openPaymentModal() {
  const cu = get(STORAGE.currentUser);
  if (!hasPermission(cu, 'perm_payments_create')) { showToast('No permission to create payments','error'); return; }
  document.getElementById('payDate').value=new Date().toISOString().split('T')[0]; openModal('paymentModal');
}
function savePayment() {
  const p = { id:uid(), paymentNo:'PAY-'+Date.now(), date:document.getElementById('payDate').value, vendor:document.getElementById('payVendor').value, amount:parseFloat(document.getElementById('payAmt').value)||0, paymentMethod:document.getElementById('payMethod').value, bankRef:document.getElementById('payRef').value, notes:document.getElementById('payNotes').value, createdBy:get(STORAGE.currentUser)?.name||'' };
  let data = get(STORAGE.payments,[]); data.push(p); set(STORAGE.payments, data);
  closeModal('paymentModal'); renderPayments(); showToast('Payment saved'); syncToSheets('syncPayment', p);
}
function renderPayments() {
  const data = get(STORAGE.payments,[]);
  const cu = get(STORAGE.currentUser);
  const canDelete = hasPermission(cu, 'perm_payments_delete');
  const canCreate = hasPermission(cu, 'perm_payments_create');
  // Hide/show Add Payment button
  const createBtn = document.querySelector('#page-payments .btn-primary[onclick*="openPaymentModal"]');
  if (createBtn) createBtn.style.display = canCreate ? '' : 'none';
  const tbody = document.getElementById('paymentsBody');
  tbody.innerHTML = data.length ? data.map(p=>`<tr><td>${p.paymentNo}</td><td>${p.date}</td><td>${p.vendor}</td><td class="text-right fw-700">${fmtCur(p.amount)}</td><td>${p.paymentMethod}</td><td>${canDelete ? `<button class="btn btn-danger btn-sm btn-icon" onclick="deletePay('${p.id}')"><i class="fas fa-trash"></i></button>` : ''}</td></tr>`).join('') : '<tr><td colspan="6" class="text-center" style="padding:40px;color:var(--text3)">No payments</td></tr>';
}
function deletePay(id) {
  const cu = get(STORAGE.currentUser);
  if (!hasPermission(cu, 'perm_payments_delete')) { showToast('No permission to delete payments','error'); return; }
  if(!confirm('Delete?'))return; set(STORAGE.payments,get(STORAGE.payments,[]).filter(p=>p.id!==id)); renderPayments();
}

// ===== USERS & GRANULAR PERMISSIONS =====

// All permission checkbox IDs - must match the IDs in Index.html
const PERM_CHECKBOXES = [
  'perm_invoices_view','perm_invoices_create','perm_invoices_edit','perm_invoices_delete',
  'perm_expenses_view','perm_expenses_create','perm_expenses_edit','perm_expenses_delete',
  'perm_receipts_view','perm_receipts_create','perm_receipts_edit','perm_receipts_delete',
  'perm_payments_view','perm_payments_create','perm_payments_edit','perm_payments_delete',
  'perm_masters_customers','perm_masters_products',
  'perm_other_reports','perm_other_activitylog','perm_other_settings'
];

// Default full-access permissions for Admin
function getFullPermissions() {
  const perms = {};
  PERM_CHECKBOXES.forEach(id => perms[id] = true);
  return perms;
}

// Read all permission checkbox states into an object
function getPermissionsFromCheckboxes() {
  const perms = {};
  PERM_CHECKBOXES.forEach(id => {
    const el = document.getElementById(id);
    perms[id] = el ? el.checked : false;
  });
  return perms;
}

// Set permission checkboxes from a permissions object
function setPermissionCheckboxes(perms) {
  PERM_CHECKBOXES.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.checked = !!(perms && perms[id]);
  });
}

// When Role dropdown changes
function onRoleChange() {
  const role = document.getElementById('uRole').value;
  const section = document.getElementById('permissionsSection');
  if (role === 'Admin') {
    // Admin gets full access - check all and disable editing
    setPermissionCheckboxes(getFullPermissions());
    PERM_CHECKBOXES.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = true;
    });
    // Hide presets for Admin
    document.querySelectorAll('#permissionsSection .btn-outline').forEach(b => b.style.display = 'none');
    if (section) section.style.opacity = '0.7';
  } else {
    // Staff/Viewer - enable checkboxes for manual selection
    PERM_CHECKBOXES.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = false;
    });
    document.querySelectorAll('#permissionsSection .btn-outline').forEach(b => b.style.display = '');
    if (section) section.style.opacity = '1';
    if (role === 'Viewer') {
      // Viewer default: view-only permissions
      applyPreset('viewAll');
    } else if (role === 'Staff') {
      // Staff default: clear and let admin pick
      applyPreset('clearAll');
    }
  }
}

// Quick Preset button handler
function applyPreset(preset) {
  // First clear all
  setPermissionCheckboxes({});
  switch(preset) {
    case 'invoiceOnly':
      ['perm_invoices_view','perm_invoices_create','perm_invoices_edit','perm_invoices_delete',
       'perm_masters_customers','perm_masters_products'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = true;
      });
      break;
    case 'expensePayment':
      ['perm_expenses_view','perm_expenses_create','perm_expenses_edit','perm_expenses_delete',
       'perm_payments_view','perm_payments_create','perm_payments_edit','perm_payments_delete'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = true;
      });
      break;
    case 'receiptOnly':
      ['perm_receipts_view','perm_receipts_create','perm_receipts_edit','perm_receipts_delete'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = true;
      });
      break;
    case 'viewAll':
      // Check all "view" checkboxes only
      ['perm_invoices_view','perm_expenses_view','perm_receipts_view','perm_payments_view',
       'perm_masters_customers','perm_masters_products',
       'perm_other_reports','perm_other_activitylog','perm_other_settings'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.checked = true;
      });
      break;
    case 'clearAll':
      // Already cleared above
      break;
  }
}

// Check if a user has a specific permission
function hasPermission(user, permKey) {
  if (!user) return false;
  if (user.role === 'Admin') return true;
  if (!user.permissions) return false;
  return !!user.permissions[permKey];
}

// Map page IDs to their permission keys for sidebar/page access
const PAGE_PERM_MAP = {
  invoices: 'perm_invoices_view',
  expenses: 'perm_expenses_view',
  receipts: 'perm_receipts_view',
  payments: 'perm_payments_view',
  customers: 'perm_masters_customers',
  products: 'perm_masters_products',
  reports: 'perm_other_reports',
  settings: 'perm_other_settings',
  users: null  // Only Admin can access - handled separately
};

function openUserModal(id=null) {
  document.getElementById('editUserId').value = id||'';
  document.getElementById('userModalTitle').textContent = id ? 'Edit User' : 'Add User';
  if (id) {
    const u = get(STORAGE.users,[]).find(u=>u.id===id);
    if (u) {
      document.getElementById('uName').value = u.name||'';
      document.getElementById('uUsername').value = u.username||'';
      document.getElementById('uPassword').value = '';
      document.getElementById('uRole').value = u.role||'Staff';
      document.getElementById('uEmail').value = u.email||'';
      document.getElementById('uStatus').value = u.status||'Active';
      // Load saved permissions into checkboxes
      if (u.role === 'Admin') {
        setPermissionCheckboxes(getFullPermissions());
      } else {
        setPermissionCheckboxes(u.permissions || {});
      }
    }
  } else {
    ['uName','uUsername','uPassword','uEmail'].forEach(i=>{ const el=document.getElementById(i); if(el) el.value=''; });
    document.getElementById('uRole').value = 'Staff';
    document.getElementById('uStatus').value = 'Active';
    setPermissionCheckboxes({});
  }
  onRoleChange();
  openModal('userModal');
}

function saveUser() {
  const name = document.getElementById('uName').value.trim();
  const username = document.getElementById('uUsername').value.trim();
  const password = document.getElementById('uPassword').value;
  if (!name||!username) return showToast('Name and username required','warning');
  const id = document.getElementById('editUserId').value;
  let users = get(STORAGE.users,[]);
  const existing = users.find(u=>u.username===username && u.id!==id);
  if (existing) return showToast('Username already exists','error');
  const role = document.getElementById('uRole').value;
  // Collect granular permissions from checkboxes
  const permissions = role === 'Admin' ? getFullPermissions() : getPermissionsFromCheckboxes();
  const user = {
    id: id || uid(),
    name,
    username,
    passwordHash: password ? hashPwd(password) : (users.find(u=>u.id===id)?.passwordHash || ''),
    role,
    permissions,
    email: document.getElementById('uEmail').value,
    status: document.getElementById('uStatus').value,
    createdAt: new Date().toISOString()
  };
  const idx = users.findIndex(u=>u.id===user.id);
  if (idx>=0) users[idx]=user; else users.push(user);
  set(STORAGE.users, users);
  // If editing currently logged-in user, update session
  const cu = get(STORAGE.currentUser);
  if (cu && cu.id === user.id) {
    set(STORAGE.currentUser, user);
  }
  closeModal('userModal');
  renderUsers();
  showToast('User saved');
  syncToSheets('syncUser', user);
}

// Count how many permissions a user has enabled
function countPerms(perms) {
  if (!perms) return 0;
  return Object.values(perms).filter(v => v === true).length;
}

function renderUsers() {
  const users = get(STORAGE.users,[]);
  const tbody = document.getElementById('usersBody');
  if (!tbody) return;
  const currentUser = get(STORAGE.currentUser);
  const roleColors = { Admin:'#1e40af', Staff:'#059669', Viewer:'#64748b' };
  tbody.innerHTML = users.map(u=>{
    const color = roleColors[u.role] || '#64748b';
    const permCount = u.role === 'Admin' ? PERM_CHECKBOXES.length : countPerms(u.permissions);
    const permLabel = u.role === 'Admin' ? 'Full Access' : `${permCount}/${PERM_CHECKBOXES.length} permissions`;
    return `<tr>
      <td><strong>${u.name}</strong>${u.email?'<br><small style="color:var(--text2)">'+u.email+'</small>':''}</td>
      <td><code style="font-size:12px">${u.username}</code></td>
      <td><span class="badge" style="background:${color};color:white">${u.role}</span><br><small style="color:var(--text2);font-size:10px">${permLabel}</small></td>
      <td><span class="badge badge-${u.status==='Active'?'green':'red'}">${u.status}</span></td>
      <td>
        <div class="table-actions">
          <button class="btn btn-outline btn-sm btn-icon" onclick="openUserModal('${u.id}')" title="Edit"><i class="fas fa-edit"></i></button>
          ${u.id!==currentUser?.id ? `<button class="btn btn-danger btn-sm btn-icon" onclick="deleteUser('${u.id}')" title="Delete"><i class="fas fa-trash"></i></button>` : '<span class="badge badge-blue" style="font-size:10px">You</span>'}
        </div>
      </td>
    </tr>`;
  }).join('');
}

function deleteUser(id) {
  if (!confirm('Delete user?')) return;
  const cu = get(STORAGE.currentUser);
  if (cu && cu.id === id) return showToast('Cannot delete yourself','error');
  set(STORAGE.users, get(STORAGE.users,[]).filter(u=>u.id!==id));
  renderUsers();
}

// ===== EXCEL HELPERS =====
async function readExcelFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const data = e.target.result;
        const workbook = XLSX.read(data, {type:'binary', cellDates:true});
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        // IMPORTANT: raw:true returns actual numbers from Excel (not comma-formatted strings)
        // raw:false would return "15,000.00" which parseFloat truncates to 15!
        const rows = XLSX.utils.sheet_to_json(sheet, {header:1, raw:true, defval:null, dateNF:'yyyy-mm-dd'});
        // Remove trailing fully-blank rows
        while (rows.length && rows[rows.length-1].every(c => c === null || c === undefined || String(c).trim() === '')) rows.pop();
        resolve(rows);
      } catch(err) { reject(err); }
    };
    reader.onerror = reject;
    reader.readAsBinaryString(file);
  });
}

// Safe number parser: handles raw numbers, comma-formatted strings, and nulls
function parseNum(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  // Remove commas and spaces from string before parsing
  const cleaned = String(val).replace(/,/g, '').replace(/\s/g, '').trim();
  const n = parseFloat(cleaned);
  return isNaN(n) ? 0 : n;
}

function showUploadPreview(previewId, rows, actionsId) {
  if (!rows.length) return;
  const headers = rows[0];
  const dataRows = rows.slice(1);
  const preview = document.getElementById(previewId);
  // Format cell for display - handle Date objects and numbers
  const fmtCell = (val) => {
    if (val === null || val === undefined) return '';
    if (val instanceof Date) return val.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'});
    if (typeof val === 'number' && !isNaN(val)) {
      // Check if it might be an Excel serial date (values > 40000 are likely dates after year 2000)
      if (val > 40000 && val < 60000) {
        const excelEpoch = new Date(1899, 11, 30);
        const d = new Date(excelEpoch.getTime() + val * 86400000);
        return d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'});
      }
      return val.toLocaleString('en-IN');
    }
    return String(val);
  };
  preview.innerHTML = `
    <div class="upload-info"><i class="fas fa-check-circle"></i> ${dataRows.length} rows loaded from file. Review below.</div>
    <div class="preview-table-wrap">
      <table>
        <thead><tr>${headers.map(h=>`<th>${h||''}</th>`).join('')}</tr></thead>
        <tbody>${dataRows.slice(0,10).map(row=>`<tr>${headers.map((_,i)=>`<td style="font-size:12px">${fmtCell(row[i])}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
      ${dataRows.length>10?`<p style="padding:8px;font-size:12px;color:var(--text2);text-align:center">... and ${dataRows.length-10} more rows</p>`:''}
    </div>`;
  document.getElementById(actionsId).classList.remove('hidden');
}

function exportToExcel(rows, sheetName) {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${sheetName}_${new Date().toISOString().split('T')[0]}.xlsx`);
  showToast('Excel exported successfully');
}

// ===== UTILITIES =====
function escHtml(str) {
  return String(str||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function numberToWords(amount) {
  const ones = ['','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
  const tens = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];
  
  function convert(n) {
    if (n === 0) return '';
    if (n < 20) return ones[n] + ' ';
    if (n < 100) return tens[Math.floor(n/10)] + ' ' + convert(n%10);
    if (n < 1000) return ones[Math.floor(n/100)] + ' Hundred ' + convert(n%100);
    if (n < 100000) return convert(Math.floor(n/1000)) + 'Thousand ' + convert(n%1000);
    if (n < 10000000) return convert(Math.floor(n/100000)) + 'Lakh ' + convert(n%100000);
    return convert(Math.floor(n/10000000)) + 'Crore ' + convert(n%10000000);
  }
  
  const num = Math.floor(amount);
  const paise = Math.round((amount - num) * 100);
  let result = convert(num).trim() + ' Rupees';
  if (paise > 0) result += ' and ' + convert(paise).trim() + ' Paise';
  return result;
}
