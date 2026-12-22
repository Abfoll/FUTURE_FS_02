const $ = selector => document.querySelector(selector);
const esc = value => String(value).replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`);
const money = value => '$' + Number(value).toLocaleString('en-US');
const day = offset => {
  const date = new Date();
  date.setDate(date.getDate() + offset);
  return date.toLocaleDateString('en-CA');
};

const STAGES = ['Lead', 'Qualified', 'Proposal', 'Negotiation', 'Won'];
const VIEWS = ['dashboard', 'contacts', 'pipeline', 'tasks', 'reports'];
const VIEW_META = {
  dashboard: ['Your sales at a glance', 'Track pipeline health, revenue, and the next actions for your team.'],
  contacts: ['Manage your relationships', 'Keep every contact and company detail close at hand.'],
  pipeline: ['Move deals forward', 'See every opportunity by stage and keep momentum visible.'],
  tasks: ['Stay on top of follow-ups', 'Prioritize the next steps that keep deals moving.'],
  reports: ['Understand your performance', 'Review conversion trends and revenue across your pipeline.'],
};
const NAV_ICONS = {
  dashboard: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  contacts: '<circle cx="9" cy="8" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.8M17 14a5 5 0 0 1 3.5 4.8"/>',
  pipeline: '<path d="M4 5h16M4 12h16M4 19h16"/><circle cx="8" cy="5" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="11" cy="19" r="1"/>',
  tasks: '<path d="m5 12 4 4L19 6"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
  reports: '<path d="M4 19V5m0 14h16"/><path d="M8 16v-4m4 4V8m4 8v-6"/>',
};

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

let data = [];
let currentUser = null;
let authReady = false;
let authMessage = '';

async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error('Could not reach LeadLoop. Check that the server is running and try again.');
    }
    throw error;
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error('This page is not connected to the CRM API. Run `npm run dev` and open http://localhost:3001.');
    }
    throw error;
  }
  if (!response.ok) throw new ApiError(response.status, payload.error || 'The request could not be completed.');
  return payload;
}

function showError(error) {
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  if (error instanceof ApiError && error.status === 401 && currentUser) {
    currentUser = null;
    data = [];
    authMessage = message;
    location.hash = 'login';
    return;
  }

  const authError = $('#aerr');
  if (authError && !$('#auth').hidden) {
    authError.textContent = message;
    return;
  }

  const dialog = $('#dlg');
  if (dialog.open) {
    let dialogError = dialog.querySelector('[data-dialog-error]');
    if (!dialogError) {
      dialogError = document.createElement('p');
      dialogError.className = 'notice';
      dialogError.dataset.dialogError = '';
      dialogError.setAttribute('role', 'alert');
      dialog.querySelector('form')?.before(dialogError);
    }
    if (dialogError) {
      dialogError.textContent = message;
      return;
    }
  }

  const notice = $('#appNotice');
  notice.textContent = message;
  notice.hidden = false;
}

async function refreshLeads() {
  data = await api('/api/leads');
  draw();
}

const find = id => data.find(lead => String(lead.id) === String(id));
const tasks = () => data.flatMap(lead => lead.tasks.map((task, index) => ({ ...task, index, lead })));
const match = () => {
  const query = $('#q').value.trim().toLowerCase();
  return data.filter(lead => `${lead.name} ${lead.company} ${lead.owner}`.toLowerCase().includes(query));
};

const bars = rows => {
  const max = Math.max(1, ...rows.map(row => row[1]));
  return rows.map(([label, value, text]) => `
    <div>${esc(label)}: <b>${esc(text)}</b></div>
    <div class="track"><div class="bar" style="width:${value / max * 100}%"></div></div>
  `).join('');
};

const byStage = () => STAGES.map(stage => {
  const value = data
    .filter(lead => lead.stage === stage)
    .reduce((total, lead) => total + lead.value, 0);
  return [stage, value, money(value)];
});

const taskList = list => list.map(task => `
  <div class="c task-card">
    <label>
      <input type="checkbox" data-task="${esc(task.lead.id)}:${esc(task.id)}" ${task.done ? 'checked' : ''}>
      ${task.done ? '<s>' : ''}${esc(task.t)}${task.done ? '</s>' : ''}
    </label>
    <small>${esc(task.lead.name)}, due ${esc(task.d)}</small>
  </div>
`).join('') || '<p class="empty-state">No follow-ups yet. Open a contact to add a reminder.</p>';

const setSiteMenu = open => {
  $('#siteMenu').classList.toggle('is-open', open);
  $('#siteMenuToggle').setAttribute('aria-expanded', String(open));
  $('#siteMenuToggle').setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
};

const setAppMenu = open => {
  $('#app').classList.toggle('nav-open', open);
  $('#appMenuToggle').setAttribute('aria-expanded', String(open));
  $('#appMenuToggle').setAttribute('aria-label', open ? 'Close CRM navigation' : 'Open CRM navigation');
  $('#appNavBackdrop').hidden = !open;
};

$('#siteMenuToggle').addEventListener('click', () => setSiteMenu(!$('#siteMenu').classList.contains('is-open')));
$('#siteMenu').addEventListener('click', event => {
  if (event.target.closest('a')) setSiteMenu(false);
});
$('#appMenuToggle').addEventListener('click', () => setAppMenu(!$('#app').classList.contains('nav-open')));
$('#appNavBackdrop').addEventListener('click', () => setAppMenu(false));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    setSiteMenu(false);
    setAppMenu(false);
  }
});

function authDraw(view) {
  const signup = view === 'signup';
  const forgot = view === 'forgot';
  const reset = view === 'reset';
  const resetToken = reset
    ? new URLSearchParams(location.hash.split('?')[1] || '').get('token') || ''
    : '';
  const title = signup
    ? 'Create your account'
    : forgot
      ? 'Reset your password'
      : reset
        ? 'Choose a new password'
        : 'Log in';
  const button = signup
    ? 'Create account'
    : forgot
      ? 'Send reset link'
      : reset
        ? 'Update password'
        : 'Log in';
  const heading = signup
    ? 'Start closing more deals today.'
    : forgot
      ? 'Get back into your workspace.'
      : reset
        ? 'Secure your account with a new password.'
        : 'Welcome back. Your pipeline missed you.';
  const description = signup
    ? 'Create a secure account to manage your sales workspace.'
    : forgot
      ? 'Enter your account email and we’ll send a one-time reset link.'
      : reset
        ? 'Your reset link is secure and expires after 30 minutes.'
        : 'Sign in to pick up where you left off.';
  const fields = signup
    ? '<input name="name" autocomplete="name" placeholder="Full name" maxlength="120" required>'
    : '';
  const passwordFields = signup || reset
    ? `<input name="password" type="password" autocomplete="new-password" placeholder="Password (8+ characters)" minlength="8" required>
       ${reset ? '<input name="confirmPassword" type="password" autocomplete="new-password" placeholder="Confirm new password" minlength="8" required>' : ''}`
    : forgot
      ? ''
      : '<input name="password" type="password" autocomplete="current-password" placeholder="Password" required>';
  const emailField = reset
    ? `<input type="hidden" name="token" value="${esc(resetToken)}">`
    : '<input name="email" type="email" autocomplete="email" placeholder="Work email" required>';
  const footer = signup
    ? 'Have an account? <a href="#login">Log in</a>'
    : forgot || reset
      ? '<a href="#login">Back to log in</a>'
      : 'New here? <a href="#signup">Create an account</a>';
  const forgotLink = !signup && !forgot && !reset
    ? '<small><a href="#forgot">Forgot your password?</a></small>'
    : '';

  $('#auth').innerHTML = `
    <div class="au">
      <div class="aul">
        <a class="logo" href="#home" aria-label="LeadLoop home">LeadLoop</a>
        <h2>${heading}</h2>
        <p>${description}</p>
      </div>
      <form class="aur" data-form="${view}">
        <h2>${title}</h2>
        ${fields}
        ${emailField}
        ${passwordFields}
        <button class="p">${button}</button>
        <p role="alert" id="aerr" aria-live="polite"></p>
        ${forgotLink}
        <small>${footer}</small>
      </form>
    </div>
  `;
  if (authMessage) {
    $('#aerr').textContent = authMessage;
    authMessage = '';
  }
}

function draw() {
  const view = location.hash.slice(1).split('?')[0];
  const authView = ['login', 'signup', 'forgot', 'reset'].includes(view);
  const appView = VIEWS.includes(view);

  if (appView && !authReady) {
    $('#land').hidden = true;
    $('#auth').hidden = true;
    $('#app').hidden = false;
    $('#view').innerHTML = '<p class="empty-state">Checking your account…</p>';
    return;
  }
  if (appView && !currentUser) {
    location.hash = 'login';
    return;
  }

  $('#land').hidden = appView || authView;
  $('#auth').hidden = !authView;
  $('#app').hidden = !appView;
  $('#appNotice').hidden = true;
  if (authView) {
    authDraw(view);
    return;
  }
  if (!appView) return;

  const initial = currentUser.name.slice(0, 1).toUpperCase();
  $('#side').innerHTML = `
    <a class="side-brand" href="#home"><span class="side-brand-mark">L</span><span>LeadLoop</span></a>
    <p class="workspace-label">WORKSPACE</p>
    <nav class="side-nav" aria-label="CRM sections">
      ${VIEWS.map(item => `
        <a href="#${item}" ${item === view ? 'aria-current="page"' : ''}>
          <svg viewBox="0 0 24 24" aria-hidden="true">${NAV_ICONS[item]}</svg>
          <span>${item}</span>
        </a>
      `).join('')}
    </nav>
    <div class="side-footer">
      <div class="side-user">
        <span class="side-avatar">${esc(initial)}</span>
        <span class="side-user-copy"><b>${esc(currentUser.name)}</b><small>Workspace member</small></span>
      </div>
      <div class="side-actions"><button id="out">Log out</button></div>
    </div>
  `;
  $('#appMobileAvatar').textContent = initial;
  $('#appMobileAvatar').setAttribute('aria-label', `Signed in as ${currentUser.name}`);

  const [title, description] = VIEW_META[view];
  $('#pageHeading').innerHTML = `
    <p class="view-eyebrow">LEADLOOP <span>/</span> WORKSPACE</p>
    <h1>${title}</h1>
    <p class="view-description">${description}</p>
  `;

  const visibleLeads = match();
  const openLeads = data.filter(lead => !['Won', 'Lost'].includes(lead.stage));
  const wonCount = data.filter(lead => lead.stage === 'Won').length;
  const lostCount = data.filter(lead => lead.stage === 'Lost').length;
  let html = '';

  if (view === 'dashboard') {
    const dueToday = tasks().filter(task => !task.done && task.d === day(0)).length;
    const stats = [
      ['Total pipeline value', money(openLeads.reduce((total, lead) => total + lead.value, 0))],
      ['Open deals', openLeads.length],
      ['Win rate', wonCount + lostCount ? `${Math.round(wonCount / (wonCount + lostCount) * 100)}%` : '—'],
      ['Tasks due today', dueToday],
    ];
    const recent = data
      .flatMap(lead => lead.log.map(([date, message]) => [date, `${lead.name}: ${message}`]))
      .sort((left, right) => right[0].localeCompare(left[0]))
      .slice(0, 6);
    html = `
      <div class="g">
        ${stats.map(([label, value]) => `<div class="c"><small>${label}</small><h2>${value}</h2></div>`).join('')}
      </div>
      <div class="c dashboard-panel"><h3>Value by stage</h3>${bars(byStage())}</div>
      <div class="c dashboard-panel">
        <h3>Recent activity</h3>
        ${recent.length
          ? recent.map(([date, message]) => `<div class="activity-row"><small>${esc(date)}</small><span>${esc(message)}</span></div>`).join('')
          : '<p class="empty-state">Activity will appear here as your team updates leads.</p>'}
      </div>
    `;
  }

  if (view === 'contacts') {
    html = `
      <div class="scroll">
        <table>
          <thead><tr><th>Name</th><th>Company</th><th>Stage</th><th>Status</th><th></th></tr></thead>
          <tbody>
            ${visibleLeads.length ? visibleLeads.map(lead => `
              <tr>
                <td><span class="contact-name">${esc(lead.name)}</span><small class="contact-email">${esc(lead.email)}</small></td>
                <td>${esc(lead.company)}</td>
                <td><span class="stage-pill" data-stage="${esc(lead.stage)}">${esc(lead.stage)}</span></td>
                <td><span class="status-pill" data-status="${esc(lead.status)}">${esc(lead.status)}</span></td>
                <td><button data-open="${esc(lead.id)}">View</button></td>
              </tr>
            `).join('') : '<tr><td class="empty-state" colspan="5">No contacts yet. Add your first lead to get started.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  }

  if (view === 'pipeline') {
    html = `
      <div class="kan">
        ${[...STAGES, 'Lost'].map(stage => {
          const leads = visibleLeads.filter(lead => lead.stage === stage);
          return `
            <div class="col" data-stage="${stage}">
              <b>${stage}<span class="column-count">${leads.length}</span></b>
              ${leads.map(lead => `
                <div class="c" draggable="true" data-id="${esc(lead.id)}">
                  <b>${esc(lead.company)}</b>
                  <div>${money(lead.value)}</div>
                  <small>${esc(lead.name)} · ${esc(lead.owner)}</small>
                  <small>Due ${esc(lead.due)}</small>
                  <button data-open="${esc(lead.id)}">Open</button>
                </div>
              `).join('')}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  if (view === 'tasks') {
    const visibleTasks = tasks()
      .filter(task => visibleLeads.includes(task.lead))
      .sort((left, right) => left.done - right.done || left.d.localeCompare(right.d));
    html = taskList(visibleTasks);
  }

  if (view === 'reports') {
    const reach = STAGES.map((stage, index) => {
      const count = data.filter(lead => STAGES.indexOf(lead.stage) >= index).length;
      return [stage, count, `${count} deals`];
    });
    const owners = [...new Set(data.map(lead => lead.owner))].map(owner => {
      const value = data
        .filter(lead => lead.owner === owner && lead.stage === 'Won')
        .reduce((total, lead) => total + lead.value, 0);
      return [owner, value, money(value)];
    });
    html = `
      <div class="g">
        <div class="c"><h3>Stage conversion (excluding lost)</h3>${bars(reach)}</div>
        <div class="c"><h3>Won revenue by owner</h3>${bars(owners)}</div>
      </div>
    `;
  }

  $('#view').innerHTML = html;
}

function showDialog(html, side = false) {
  const dialog = $('#dlg');
  dialog.className = side ? 'side' : '';
  dialog.innerHTML = `<button data-close type="button">Close</button>${html}`;
  if (!dialog.open) dialog.showModal();
}

function openLead(id) {
  const lead = find(id);
  if (!lead) return;
  const peers = data.filter(item => item.company === lead.company && item.id !== lead.id);
  showDialog(`
    <h2>${esc(lead.name)}</h2>
    <p>${esc(lead.company)}, ${esc(lead.email)}<br>${money(lead.value)}, owner ${esc(lead.owner)}
      ${peers.length ? `<br>Also at this company: ${peers.map(peer => esc(peer.name)).join(', ')}` : ''}
    </p>
    <label>Stage
      <select data-set="stage" data-id="${esc(id)}">
        ${[...STAGES, 'Lost'].map(stage => `<option ${stage === lead.stage ? 'selected' : ''}>${stage}</option>`).join('')}
      </select>
    </label>
    <label>Status
      <select data-set="status" data-id="${esc(id)}">
        ${['Active', 'Customer', 'Inactive'].map(status => `<option ${status === lead.status ? 'selected' : ''}>${status}</option>`).join('')}
      </select>
    </label>
    <form data-form="note" data-id="${esc(id)}">
      <input name="body" maxlength="5000" placeholder="Add a note" required>
      <button class="p">Save note</button>
    </form>
    <form data-form="task" data-id="${esc(id)}">
      <input name="title" maxlength="240" placeholder="Follow-up task" required>
      <input name="due" type="date" value="${day(1)}" required>
      <button>Add reminder</button>
    </form>
    <h3>Tasks</h3>${taskList(tasks().filter(task => task.lead.id === lead.id))}
    <h3>Activity timeline</h3>
    ${lead.log.length
      ? lead.log.map(([date, message]) => `<p><small>${esc(date)}</small><br>${esc(message)}</p>`).join('')
      : '<p class="empty-state">No activity yet.</p>'}
  `, true);
}

const card = ([title, description]) => `
  <div class="c"><h3>${title}</h3><span class="m">${description}</span></div>
`;

$('#feat').innerHTML = [
  ['Contact and company profiles', 'Details, colleagues and history in one place.'],
  ['Drag-and-drop pipeline', 'Move deals between stages as they progress.'],
  ['Tasks and reminders', 'See what needs a follow-up today.'],
  ['Activity timeline', 'Every note and stage change, dated.'],
  ['Sales analytics', 'Pipeline value, win rate and conversion.'],
].map(card).join('');

$('#uses').innerHTML = [
  ['Sales', 'Capture a lead, qualify it, send a proposal, close.'],
  ['Account management', 'Review history, set renewal reminders, grow accounts.'],
  ['Customer support', 'Log an issue as a note, assign a follow-up, confirm it’s resolved.'],
].map(card).join('');

const renderPlans = () => {
  $('#plans').innerHTML = [
    ['Starter', 15, 'Contacts, pipeline and tasks'],
    ['Growth', 35, 'Adds reports and integrations'],
    ['Scale', 69, 'Adds permissions and priority support'],
  ].map(([name, price, description]) => `
    <div class="c">
      <h3>${name}</h3>
      <h2>$${$('#annual').checked ? Math.round(price * .8) : price}<small> /user/month</small></h2>
      <p>${description}</p>
      <small>${$('#annual').checked ? 'Billed annually' : 'Billed monthly'}</small>
      <p><a class="btn p" href="#signup">Start Free Trial</a></p>
    </div>
  `).join('');
};

$('#annual').addEventListener('change', renderPlans);
renderPlans();

$('#faq').innerHTML = [
  ['Is there a free trial?', 'Create an account to start using LeadLoop.'],
  ['Where is my data kept?', 'Your CRM data is stored in the LeadLoop database and tied to your account.'],
  ['Can I change plans?', 'Plans are sample pricing and billing is not enabled in this app yet.'],
].map(([question, answer]) => `
  <details class="c"><summary>${question}</summary><p>${answer}</p></details>
`).join('');

$('#book').addEventListener('click', () => showDialog(`
  <h2>Book a demo</h2>
  <form data-form="demo">
    <input name="name" autocomplete="name" placeholder="Name" maxlength="120" required>
    <input name="email" type="email" autocomplete="email" placeholder="Work email" required>
    <textarea name="message" maxlength="5000" placeholder="What would you like to discuss?" required></textarea>
    <button class="p">Request demo</button>
  </form>
`));

$('#new').addEventListener('click', () => showDialog(`
  <h2>Add lead or deal</h2>
  <form data-form="new">
    <input name="name" maxlength="120" placeholder="Contact name" required>
    <input name="company" maxlength="160" placeholder="Company" required>
    <input name="email" type="email" maxlength="254" placeholder="Email" required>
    <input name="value" type="number" min="0" max="1000000000" step="0.01" placeholder="Deal value (USD)" required>
    <input name="owner" maxlength="120" value="${esc(currentUser?.name || '')}" placeholder="Owner" required>
    <label>Due date <input name="due" type="date" value="${day(14)}" required></label>
    <button class="p">Add lead</button>
  </form>
`));

document.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.open) openLead(button.dataset.open);
  if ('close' in button.dataset) $('#dlg').close();
  if (button.id === 'out') {
    try {
      await api('/api/auth/logout', { method: 'POST' });
      currentUser = null;
      data = [];
      location.hash = 'login';
    } catch (error) {
      showError(error);
    }
  }
});

document.addEventListener('change', async event => {
  const element = event.target;
  const { task, set, id } = element.dataset;

  try {
    if (task) {
      const [, taskId] = task.split(':');
      await api(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        body: { done: element.checked },
      });
      await refreshLeads();
      if ($('#dlg').open) openLead(task.split(':')[0]);
    }

    if (set) {
      await api(`/api/leads/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { [set]: element.value },
      });
      await refreshLeads();
      if ($('#dlg').open) openLead(id);
    }
  } catch (error) {
    showError(error);
  }
});

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!form.matches('form[data-form]')) return;
  event.preventDefault();

  const { form: formType, id } = form.dataset;
  const values = Object.fromEntries(new FormData(form));

  try {
    if (formType === 'signup' || formType === 'login') {
      const result = await api(`/api/auth/${formType}`, {
        method: 'POST',
        body: {
          ...(formType === 'signup' ? { name: values.name.trim() } : {}),
          email: values.email.trim(),
          password: values.password,
        },
      });
      currentUser = result.user;
      authReady = true;
      await refreshLeads();
      location.hash = 'dashboard';
      return;
    }

    if (formType === 'forgot') {
      const result = await api('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: values.email.trim() },
      });
      $('#aerr').textContent = result.message;
      return;
    }

    if (formType === 'reset') {
      if (values.password !== values.confirmPassword) {
        throw new Error('The passwords do not match.');
      }
      const result = await api('/api/auth/reset-password', {
        method: 'POST',
        body: { token: values.token, password: values.password },
      });
      currentUser = null;
      data = [];
      authReady = true;
      authMessage = result.message;
      location.hash = 'login';
      return;
    }

    if (formType === 'demo') {
      await api('/api/public/leads', {
        method: 'POST',
        body: {
          name: values.name.trim(),
          email: values.email.trim(),
          source: 'book-a-demo',
          message: values.message.trim(),
        },
      });
      form.outerHTML = '<p class="empty-state">Thanks — your request has been received.</p>';
      return;
    }

    if (formType === 'new') {
      const lead = await api('/api/leads', {
        method: 'POST',
        body: {
          ...values,
          name: values.name.trim(),
          company: values.company.trim(),
          email: values.email.trim(),
          value: Number(values.value),
          owner: values.owner.trim(),
        },
      });
      data.unshift(lead);
      $('#dlg').close();
      location.hash = 'pipeline';
      draw();
      return;
    }

    const endpoint = `/api/leads/${encodeURIComponent(id)}/${formType === 'note' ? 'notes' : 'tasks'}`;
    const body = formType === 'note'
      ? { body: values.body.trim() }
      : { title: values.title.trim(), due: values.due };
    await api(endpoint, { method: 'POST', body });
    await refreshLeads();
    openLead(id);
  } catch (error) {
    showError(error);
  }
});

document.addEventListener('dragstart', event => {
  const cardElement = event.target.closest?.('[data-id][draggable]');
  if (cardElement) event.dataTransfer.setData('text/plain', cardElement.dataset.id);
});

document.addEventListener('dragover', event => {
  if (event.target.closest?.('.col')) event.preventDefault();
});

document.addEventListener('drop', async event => {
  const column = event.target.closest?.('.col');
  const lead = column && find(event.dataTransfer.getData('text/plain'));
  if (!lead || lead.stage === column.dataset.stage) return;
  event.preventDefault();
  try {
    await api(`/api/leads/${encodeURIComponent(lead.id)}`, {
      method: 'PATCH',
      body: { stage: column.dataset.stage },
    });
    await refreshLeads();
  } catch (error) {
    showError(error);
  }
});

$('#q').addEventListener('input', () => {
  if (!['#contacts', '#pipeline', '#tasks'].includes(location.hash)) location.hash = 'contacts';
  draw();
});

window.addEventListener('hashchange', () => {
  setSiteMenu(false);
  setAppMenu(false);
  if ($('#dlg').open) $('#dlg').close();
  draw();
  const view = location.hash.slice(1).split('?')[0];
  if (VIEWS.includes(view) || location.hash === '#home') scrollTo(0, 0);
});

async function initialize() {
  const requestedView = location.hash.slice(1).split('?')[0];
  const requestedAppView = VIEWS.includes(requestedView);
  let initialError = null;
  try {
    const session = await api('/api/auth/me');
    currentUser = session.user;
    if (requestedAppView || requestedView === 'login' || requestedView === 'signup') {
      data = await api('/api/leads');
    }
    if (currentUser && (requestedView === 'login' || requestedView === 'signup')) {
      location.hash = 'dashboard';
    }
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) initialError = error;
    currentUser = null;
    data = [];
    if (requestedAppView) location.hash = 'login';
  }

  authReady = true;
  draw();
  if (initialError && !$('#auth').hidden) showError(initialError);
}

initialize();
