(() => {
  'use strict';

  const STORAGE_KEY = 'lifeos_app_data_v1';

  const DEFAULT_CATEGORIES = [
    { id: 'cat_work', name: 'Работа', color: '#3b82f6' },
    { id: 'cat_health', name: 'Здоровье', color: '#10b981' },
    { id: 'cat_study', name: 'Развитие', color: '#8b5cf6' },
    { id: 'cat_life', name: 'Быт и личное', color: '#f59e0b' }
  ];

  const DAYS_RU = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
  const MONTHS_RU = [
    'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
    'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
  ];

  let state = loadState();
  let selectedDate = getTodayStr();
  let activeTab = 'today';
  let taskFilter = 'all';
  let chartRange = 7;
  let reportRange = 7;

  function getTodayStr() {
    const d = new Date();
    return formatDateISO(d);
  }

  function formatDateISO(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDateISO(str) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(dateStr, delta) {
    const d = parseDateISO(dateStr);
    d.setDate(d.getDate() + delta);
    return formatDateISO(d);
  }

  function getMondayOfWeek(dateStr) {
    const d = parseDateISO(dateStr);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return formatDateISO(d);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          theme: parsed.theme || 'light',
          categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : [...DEFAULT_CATEGORIES],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          habits: Array.isArray(parsed.habits) ? parsed.habits : [],
          checkins: parsed.checkins && typeof parsed.checkins === 'object' ? parsed.checkins : {},
          focuses: parsed.focuses && typeof parsed.focuses === 'object' ? parsed.focuses : {}
        };
      }
    } catch (e) {
      console.error('Ошибка чтения данных:', e);
    }
    return {
      theme: 'light',
      categories: [...DEFAULT_CATEGORIES],
      tasks: [],
      habits: [],
      checkins: {},
      focuses: {}
    };
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast('Не удалось сохранить данные в память браузера');
    }
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }

  function escapeHTML(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    let toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme);
    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.textContent = state.theme === 'dark' ? '☀️' : '🌙';
    }
  }

  function isHabitScheduledForDate(habit, dateStr) {
    if (habit.createdAt && dateStr < habit.createdAt) return false;
    const freqType = habit.freqType || 'daily';
    if (freqType === 'daily') return true;
    if (freqType === 'days') {
      const dow = parseDateISO(dateStr).getDay();
      return Array.isArray(habit.days) && habit.days.includes(dow);
    }
    if (freqType === 'weekly_count') {
      return true;
    }
    return true;
  }

  function calculateHabitStreak(habit) {
    const logs = habit.logs || {};
    const today = getTodayStr();
    const freqType = habit.freqType || 'daily';

    if (freqType === 'weekly_count') {
      const target = Math.max(1, Number(habit.weeklyCount) || 3);
      let streakWeeks = 0;
      let weekStart = getMondayOfWeek(today);

      while (true) {
        let count = 0;
        for (let i = 0; i < 7; i++) {
          const d = addDays(weekStart, i);
          if (logs[d]) count++;
        }
        if (count >= target) {
          streakWeeks++;
          weekStart = addDays(weekStart, -7);
        } else {
          if (weekStart === getMondayOfWeek(today)) {
            weekStart = addDays(weekStart, -7);
            continue;
          }
          break;
        }
        if (streakWeeks > 200) break;
      }
      return streakWeeks;
    }

    let streak = 0;
    let cursor = today;

    for (let i = 0; i < 365; i++) {
      const scheduled = isHabitScheduledForDate(habit, cursor);
      if (!scheduled) {
        cursor = addDays(cursor, -1);
        continue;
      }
      if (logs[cursor]) {
        streak++;
        cursor = addDays(cursor, -1);
      } else {
        if (cursor === today) {
          cursor = addDays(cursor, -1);
          continue;
        }
        break;
      }
    }
    return streak;
  }

  function getDayStats(dateStr) {
    const dayTasks = state.tasks.filter(t => t.date === dateStr);
    const doneTasks = dayTasks.filter(t => t.done).length;

    const scheduledHabits = state.habits.filter(h => isHabitScheduledForDate(h, dateStr));
    const doneHabits = scheduledHabits.filter(h => h.logs && h.logs[dateStr]).length;

    const total = dayTasks.length + scheduledHabits.length;
    const completed = doneTasks + doneHabits;
    const pct = total === 0 ? 0 : Math.round((completed / total) * 100);

    return {
      totalTasks: dayTasks.length,
      doneTasks,
      totalHabits: scheduledHabits.length,
      doneHabits,
      total,
      completed,
      pct
    };
  }

  function renderCalendarStrip() {
    const strip = document.getElementById('calendar-strip');
    const titleEl = document.getElementById('current-date-label');
    if (!strip) return;

    const selObj = parseDateISO(selectedDate);
    if (titleEl) {
      const isToday = selectedDate === getTodayStr();
      const label = `${selObj.getDate()} ${MONTHS_RU[selObj.getMonth()]}`;
      titleEl.textContent = isToday ? `Сегодня, ${label}` : `${DAYS_RU[selObj.getDay()]}, ${label}`;
    }

    strip.innerHTML = '';
    for (let offset = -3; offset <= 3; offset++) {
      const dStr = addDays(selectedDate, offset);
      const dObj = parseDateISO(dStr);
      const isSelected = dStr === selectedDate;
      const isToday = dStr === getTodayStr();
      const stats = getDayStats(dStr);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `day-pill${isSelected ? ' active' : ''}${isToday ? ' today' : ''}`;
      btn.innerHTML = `
        <span class="day-name">${DAYS_RU[dObj.getDay()]}</span>
        <span class="day-num">${dObj.getDate()}</span>
        <span class="day-dot${stats.total > 0 && stats.completed === stats.total ? ' full' : stats.completed > 0 ? ' partial' : ''}"></span>
      `;
      btn.addEventListener('click', () => {
        selectedDate = dStr;
        renderAll();
      });
      strip.appendChild(btn);
    }
  }

  function renderProgressRing() {
    const stats = getDayStats(selectedDate);
    const circle = document.getElementById('progress-ring-circle');
    const pctEl = document.getElementById('progress-pct');
    const summaryEl = document.getElementById('progress-summary');

    if (pctEl) pctEl.textContent = `${stats.pct}%`;
    if (summaryEl) {
      summaryEl.textContent = stats.total === 0
        ? 'Нет запланированных задач и привычек'
        : `Выполнено ${stats.completed} из ${stats.total} (задачи: ${stats.doneTasks}/${stats.totalTasks}, привычки: ${stats.doneHabits}/${stats.totalHabits})`;
    }
    if (circle) {
      const radius = circle.r.baseVal.value || 26;
      const circumference = 2 * Math.PI * radius;
      circle.style.strokeDasharray = `${circumference} ${circumference}`;
      const offset = circumference - (stats.pct / 100) * circumference;
      circle.style.strokeDashoffset = offset;
    }
  }

  function renderFocusOfDay() {
    const input = document.getElementById('daily-focus-input');
    if (!input) return;
    input.value = state.focuses[selectedDate] || '';
  }

  function renderTodayHabits() {
    const container = document.getElementById('today-habits-list');
    if (!container) return;

    const habits = state.habits.filter(h => isHabitScheduledForDate(h, selectedDate));
    if (habits.length === 0) {
      container.innerHTML = `<div class="empty-hint">На этот день привычек не запланировано</div>`;
      return;
    }

    container.innerHTML = '';
    habits.forEach(habit => {
      const done = Boolean(habit.logs && habit.logs[selectedDate]);
      const streak = calculateHabitStreak(habit);
      const unit = habit.freqType === 'weekly_count' ? 'нед.' : 'дн.';

      const item = document.createElement('div');
      item.className = `habit-chip${done ? ' done' : ''}`;
      item.innerHTML = `
        <button type="button" class="check-circle" aria-label="Отметить привычку">${done ? '✓' : ''}</button>
        <div class="habit-chip-info">
          <span class="habit-chip-title">${escapeHTML(habit.title)}</span>
          <span class="habit-chip-streak">🔥 ${streak} ${unit}</span>
        </div>
      `;
      item.addEventListener('click', () => {
        if (!habit.logs) habit.logs = {};
        if (habit.logs[selectedDate]) {
          delete habit.logs[selectedDate];
        } else {
          habit.logs[selectedDate] = true;
        }
        saveState();
        renderAll();
      });
      container.appendChild(item);
    });
  }

  function getCategoryById(id) {
    return state.categories.find(c => c.id === id) || { id: 'none', name: 'Без сферы', color: '#94a3b8' };
  }

  function renderTasks() {
    const list = document.getElementById('tasks-list');
    if (!list) return;

    let tasks = state.tasks.filter(t => t.date === selectedDate);
    if (taskFilter === 'active') tasks = tasks.filter(t => !t.done);
    if (taskFilter === 'done') tasks = tasks.filter(t => t.done);

    const priorityOrder = { high: 1, medium: 2, low: 3 };
    tasks.sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return (priorityOrder[a.priority] || 2) - (priorityOrder[b.priority] || 2);
    });

    if (tasks.length === 0) {
      list.innerHTML = `<div class="empty-state">Список задач пуст. Нажмите «+», чтобы добавить задачу.</div>`;
      return;
    }

    list.innerHTML = '';
    tasks.forEach(task => {
      const cat = getCategoryById(task.categoryId);
      const prioMap = { high: 'Высокий', medium: 'Средний', low: 'Низкий' };

      const card = document.createElement('div');
      card.className = `task-card${task.done ? ' done' : ''}`;
      card.innerHTML = `
        <button type="button" class="task-check" aria-label="Выполнить">${task.done ? '✓' : ''}</button>
        <div class="task-body">
          <div class="task-title">${escapeHTML(task.title)}</div>
          <div class="task-meta">
            <span class="badge-cat" style="--cat-color: ${cat.color}">${escapeHTML(cat.name)}</span>
            <span class="badge-prio prio-${task.priority || 'medium'}">${prioMap[task.priority || 'medium']}</span>
          </div>
        </div>
        <div class="task-actions">
          <button type="button" class="icon-btn edit-btn" title="Редактировать">✎</button>
          <button type="button" class="icon-btn del-btn" title="Удалить">✕</button>
        </div>
      `;

      card.querySelector('.task-check').addEventListener('click', () => {
        task.done = !task.done;
        saveState();
        renderAll();
      });

      card.querySelector('.edit-btn').addEventListener('click', () => openTaskModal(task));
      card.querySelector('.del-btn').addEventListener('click', () => {
        state.tasks = state.tasks.filter(t => t.id !== task.id);
        saveState();
        renderAll();
        showToast('Задача удалена');
      });

      list.appendChild(card);
    });
  }

  function renderHabitsScreen() {
    const list = document.getElementById('habits-full-list');
    if (!list) return;

    if (state.habits.length === 0) {
      list.innerHTML = `<div class="empty-state">У вас пока нет регулярных привычек. Создайте первую!</div>`;
      return;
    }

    const today = getTodayStr();
    const last7Days = [];
    for (let i = 6; i >= 0; i--) {
      last7Days.push(addDays(today, -i));
    }

    list.innerHTML = '';
    state.habits.forEach(habit => {
      const cat = getCategoryById(habit.categoryId);
      const streak = calculateHabitStreak(habit);
      const unit = habit.freqType === 'weekly_count' ? 'нед. подряд' : 'дн. подряд';

      let freqLabel = 'Каждый день';
      if (habit.freqType === 'days' && Array.isArray(habit.days)) {
        freqLabel = habit.days.map(d => DAYS_RU[d]).join(', ') || 'Выбранные дни';
      } else if (habit.freqType === 'weekly_count') {
        freqLabel = `${habit.weeklyCount || 3} раза в неделю`;
      }

      const card = document.createElement('div');
      card.className = 'habit-card';

      const gridHtml = last7Days.map(dStr => {
        const dObj = parseDateISO(dStr);
        const done = Boolean(habit.logs && habit.logs[dStr]);
        return `
          <button type="button" class="rhythm-day${done ? ' done' : ''}" data-date="${dStr}">
            <span>${DAYS_RU[dObj.getDay()]}</span>
            <span class="rhythm-box">${done ? '✓' : dObj.getDate()}</span>
          </button>
        `;
      }).join('');

      card.innerHTML = `
        <div class="habit-card-top">
          <div>
            <div class="habit-card-title">${escapeHTML(habit.title)}</div>
            <div class="habit-card-sub">
              <span class="badge-cat" style="--cat-color: ${cat.color}">${escapeHTML(cat.name)}</span>
              <span>• ${freqLabel}</span>
            </div>
          </div>
          <div class="habit-streak-badge">🔥 ${streak} ${unit}</div>
        </div>
        <div class="rhythm-grid">${gridHtml}</div>
        <div class="habit-card-footer">
          <button type="button" class="text-btn edit-habit-btn">Изменить</button>
          <button type="button" class="text-btn danger del-habit-btn">Удалить</button>
        </div>
      `;

      card.querySelectorAll('.rhythm-day').forEach(btn => {
        btn.addEventListener('click', () => {
          const d = btn.getAttribute('data-date');
          if (!habit.logs) habit.logs = {};
          if (habit.logs[d]) delete habit.logs[d];
          else habit.logs[d] = true;
          saveState();
          renderAll();
        });
      });

      card.querySelector('.edit-habit-btn').addEventListener('click', () => openHabitModal(habit));
      card.querySelector('.del-habit-btn').addEventListener('click', () => {
        state.habits = state.habits.filter(h => h.id !== habit.id);
        saveState();
        renderAll();
        showToast('Привычка удалена');
      });

      list.appendChild(card);
    });
  }

  function renderOverviewScreen() {
    // 1. Check-in для selectedDate
    const checkin = state.checkins[selectedDate] || { mood: 0, note: '' };
    document.querySelectorAll('.mood-btn').forEach(btn => {
      const val = Number(btn.getAttribute('data-mood'));
      btn.classList.toggle('active', val === checkin.mood);
    });
    const noteEl = document.getElementById('checkin-note');
    if (noteEl && document.activeElement !== noteEl) {
      noteEl.value = checkin.note || '';
    }
    const checkinDateLabel = document.getElementById('checkin-date-label');
    if (checkinDateLabel) {
      checkinDateLabel.textContent = selectedDate === getTodayStr() ? 'за сегодня' : `за ${selectedDate}`;
    }

    // 2. График продуктивности (7 или 30 дней)
    const chartContainer = document.getElementById('productivity-chart');
    const avgEl = document.getElementById('chart-avg-label');
    if (chartContainer) {
      const today = getTodayStr();
      const days = [];
      let sumPct = 0;
      let activeDaysCount = 0;

      for (let i = chartRange - 1; i >= 0; i--) {
        const dStr = addDays(today, -i);
        const st = getDayStats(dStr);
        days.push({ date: dStr, stats: st });
        if (st.total > 0) {
          sumPct += st.pct;
          activeDaysCount++;
        }
      }

      const avg = activeDaysCount > 0 ? Math.round(sumPct / activeDaysCount) : 0;
      if (avgEl) avgEl.textContent = `Средняя эффективность: ${avg}%`;

      chartContainer.className = `bar-chart range-${chartRange}`;
      chartContainer.innerHTML = days.map(item => {
        const dObj = parseDateISO(item.date);
        const label = chartRange === 7 ? DAYS_RU[dObj.getDay()] : (dObj.getDate() % 5 === 0 || dObj.getDate() === 1 ? dObj.getDate() : '');
        const height = Math.max(4, item.stats.pct);
        return `
          <div class="bar-col" title="${item.date}: ${item.stats.pct}% (${item.stats.completed}/${item.stats.total})">
            <div class="bar-track">
              <div class="bar-fill" style="height: ${height}%"></div>
            </div>
            <span class="bar-label">${label}</span>
          </div>
        `;
      }).join('');
    }

    // 3. Баланс сфер жизни (за последние chartRange дней)
    const balanceContainer = document.getElementById('life-balance-list');
    if (balanceContainer) {
      const today = getTodayStr();
      const startDate = addDays(today, -(chartRange - 1));
      const counts = {};
      state.categories.forEach(c => { counts[c.id] = 0; });

      state.tasks.forEach(t => {
        if (t.done && t.date >= startDate && t.date <= today) {
          if (counts[t.categoryId] !== undefined) counts[t.categoryId]++;
        }
      });

      state.habits.forEach(h => {
        if (!h.logs || counts[h.categoryId] === undefined) return;
        for (let i = 0; i < chartRange; i++) {
          const d = addDays(today, -i);
          if (h.logs[d]) counts[h.categoryId]++;
        }
      });

      const totalActions = Object.values(counts).reduce((a, b) => a + b, 0);

      if (totalActions === 0) {
        balanceContainer.innerHTML = `<div class="empty-hint">Выполняйте задачи и привычки, чтобы увидеть распределение по сферам жизни.</div>`;
      } else {
        balanceContainer.innerHTML = state.categories.map(cat => {
          const val = counts[cat.id] || 0;
          const pct = Math.round((val / totalActions) * 100);
          return `
            <div class="balance-row">
              <div class="balance-head">
                <span class="balance-name">
                  <i class="dot" style="background:${cat.color}"></i>
                  ${escapeHTML(cat.name)}
                </span>
                <span class="balance-val">${val} (${pct}%)</span>
              </div>
              <div class="balance-track">
                <div class="balance-fill" style="width:${pct}%; background:${cat.color}"></div>
              </div>
            </div>
          `;
        }).join('');
      }
    }
  }

  function renderSystemScreen() {
    const catList = document.getElementById('categories-manager-list');
    if (!catList) return;

    catList.innerHTML = state.categories.map(cat => `
      <div class="cat-item">
        <div class="cat-item-left">
          <span class="cat-swatch" style="background:${cat.color}"></span>
          <span>${escapeHTML(cat.name)}</span>
        </div>
        ${state.categories.length > 1
          ? `<button type="button" class="icon-btn del-cat-btn" data-id="${cat.id}" title="Удалить сферу">✕</button>`
          : ''}
      </div>
    `).join('');

    catList.querySelectorAll('.del-cat-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        state.categories = state.categories.filter(c => c.id !== id);
        saveState();
        renderAll();
        showToast('Сфера удалена');
      });
    });
  }

  function generateAIReport(daysCount) {
    const today = getTodayStr();
    const startDate = addDays(today, -(daysCount - 1));

    let totalTasks = 0;
    let doneTasks = 0;
    const undoneList = [];
    const catStats = {};
    state.categories.forEach(c => { catStats[c.name] = 0; });

    state.tasks.forEach(t => {
      if (t.date >= startDate && t.date <= today) {
        totalTasks++;
        if (t.done) {
          doneTasks++;
          const cat = getCategoryById(t.categoryId);
          catStats[cat.name] = (catStats[cat.name] || 0) + 1;
        } else {
          undoneList.push(`- [${t.date}] ${t.title}`);
        }
      }
    });

    const habitLines = state.habits.map(h => {
      let scheduled = 0;
      let done = 0;
      for (let i = 0; i < daysCount; i++) {
        const d = addDays(today, -i);
        if (isHabitScheduledForDate(h, d)) {
          scheduled++;
          if (h.logs && h.logs[d]) done++;
        }
      }
      if (h.freqType === 'weekly_count') {
        const weeks = Math.max(1, Math.round(daysCount / 7));
        scheduled = (h.weeklyCount || 3) * weeks;
      }
      const pct = scheduled > 0 ? Math.min(100, Math.round((done / scheduled) * 100)) : 0;
      const streak = calculateHabitStreak(h);
      if (h.logs) {
        for (let i = 0; i < daysCount; i++) {
          const d = addDays(today, -i);
          if (h.logs[d]) {
            const cat = getCategoryById(h.categoryId);
            catStats[cat.name] = (catStats[cat.name] || 0) + 1;
          }
        }
      }
      return `- ${h.title}: ${done}/${scheduled} (${pct}%), текущая серия: ${streak}`;
    });

    const moodScores = [];
    const notes = [];
    for (let i = 0; i < daysCount; i++) {
      const d = addDays(today, -i);
      const ci = state.checkins[d];
      if (ci) {
        if (ci.mood) moodScores.push(ci.mood);
        if (ci.note && ci.note.trim()) notes.push(`- [${d}] (Энергия ${ci.mood || '-'}/5): ${ci.note.trim()}`);
      }
    }
    const avgMood = moodScores.length
      ? (moodScores.reduce((a, b) => a + b, 0) / moodScores.length).toFixed(1)
      : 'нет данных';

    const taskPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
    const balanceLines = Object.entries(catStats).map(([k, v]) => `- ${k}: ${v} выполненных действий`);

    return [
      `📊 ОТЧЁТ О ПРОДУКТИВНОСТИ И БАЛАНСЕ (${startDate} — ${today}, ${daysCount} дн.)`,
      ``,
      `1. ЗАДАЧИ`,
      `Выполнено: ${doneTasks} из ${totalTasks} (${taskPct}%)`,
      undoneList.length ? `Незакрытые задачи:
${undoneList.slice(0, 10).join('
')}` : `Все запланированные задачи выполнены.`,
      ``,
      `2. ПРИВЫЧКИ И РИТУАЛЫ`,
      habitLines.length ? habitLines.join('
') : `Привычки не заведены.`,
      ``,
      `3. БАЛАНС СФЕР ЖИЗНИ`,
      balanceLines.join('
'),
      ``,
      `4. ЭНЕРГИЯ И РЕФЛЕКСИЯ`,
      `Средний уровень энергии/настроения: ${avgMood} / 5`,
      notes.length ? `Заметки дня:
${notes.join('
')}` : `Заметок за период нет.`,
      ``,
      `ЗАПРОС К ИИ-НАСТАВНИКУ:`,
      `Проанализируй мою загрузку, дисциплину по привычкам, перекосы в балансе сфер жизни и уровень энергии. Дай 3 конкретные рекомендации на следующую неделю.`
    ].join('
');
  }

  function populateCategorySelects() {
    ['task-category', 'habit-category'].forEach(selId => {
      const sel = document.getElementById(selId);
      if (!sel) return;
      const current = sel.value;
      sel.innerHTML = state.categories.map(c =>
        `<option value="${c.id}">${escapeHTML(c.name)}</option>`
      ).join('');
      if (state.categories.some(c => c.id === current)) {
        sel.value = current;
      }
    });
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  function openTaskModal(task = null) {
    populateCategorySelects();
    const form = document.getElementById('task-form');
    const titleHeader = document.getElementById('task-modal-title');
    if (!form) return;

    form.reset();
    document.getElementById('task-id').value = task ? task.id : '';
    document.getElementById('task-title').value = task ? task.title : '';
    document.getElementById('task-date').value = task ? task.date : selectedDate;
    document.getElementById('task-category').value = task ? task.categoryId : (state.categories[0]?.id || '');
    document.getElementById('task-priority').value = task ? (task.priority || 'medium') : 'medium';
    if (titleHeader) titleHeader.textContent = task ? 'Редактировать задачу' : 'Новая задача';

    openModal('task-modal');
    setTimeout(() => document.getElementById('task-title')?.focus(), 100);
  }

  function openHabitModal(habit = null) {
    populateCategorySelects();
    const form = document.getElementById('habit-form');
    const titleHeader = document.getElementById('habit-modal-title');
    if (!form) return;

    form.reset();
    document.getElementById('habit-id').value = habit ? habit.id : '';
    document.getElementById('habit-title').value = habit ? habit.title : '';
    document.getElementById('habit-category').value = habit ? habit.categoryId : (state.categories[0]?.id || '');

    const freqType = habit ? (habit.freqType || 'daily') : 'daily';
    document.getElementById('habit-freq-type').value = freqType;
    document.getElementById('habit-weekly-count').value = habit ? (habit.weeklyCount || 3) : 3;

    const activeDays = habit && Array.isArray(habit.days) ? habit.days : [1, 2, 3, 4, 5];
    document.querySelectorAll('#habit-days-picker input[type="checkbox"]').forEach(cb => {
      cb.checked = activeDays.includes(Number(cb.value));
    });

    updateHabitFreqVisibility(freqType);
    if (titleHeader) titleHeader.textContent = habit ? 'Редактировать привычку' : 'Новая привычка';

    openModal('habit-modal');
    setTimeout(() => document.getElementById('habit-title')?.focus(), 100);
  }

  function updateHabitFreqVisibility(freqType) {
    const daysWrap = document.getElementById('habit-days-wrap');
    const countWrap = document.getElementById('habit-count-wrap');
    if (daysWrap) daysWrap.style.display = freqType === 'days' ? 'block' : 'none';
    if (countWrap) countWrap.style.display = freqType === 'weekly_count' ? 'block' : 'none';
  }

  function switchTab(tabName) {
    activeTab = tabName;
    document.querySelectorAll('.screen').forEach(sc => {
      sc.classList.toggle('active', sc.id === `screen-${tabName}`);
    });
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
    });
    renderAll();
  }

  function renderAll() {
    applyTheme();
    renderCalendarStrip();
    renderProgressRing();
    renderFocusOfDay();
    renderTodayHabits();
    renderTasks();
    renderHabitsScreen();
    renderOverviewScreen();
    renderSystemScreen();
  }

  function bindEvents() {
    // Нижняя навигация
    document.querySelectorAll('.nav-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    // Смена темы
    document.getElementById('theme-toggle')?.addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      saveState();
      applyTheme();
    });

    // Возврат на сегодня
    document.getElementById('today-jump-btn')?.addEventListener('click', () => {
      selectedDate = getTodayStr();
      renderAll();
    });

    // Главный фокус дня
    document.getElementById('daily-focus-input')?.addEventListener('change', (e) => {
      state.focuses[selectedDate] = e.target.value.trim();
      saveState();
      showToast('Фокус дня сохранён');
    });

    // Фильтры задач
    document.querySelectorAll('.filter-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        taskFilter = btn.getAttribute('data-filter');
        renderTasks();
      });
    });

    // Кнопки открытия модалок
    document.getElementById('fab-add-task')?.addEventListener('click', () => openTaskModal());
    document.getElementById('btn-new-habit')?.addEventListener('click', () => openHabitModal());

    // Закрытие модалок
    document.querySelectorAll('[data-close-modal]').forEach(btn => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
    });
    document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    });

    // Сохранение задачи
    document.getElementById('task-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('task-id').value;
      const title = document.getElementById('task-title').value.trim();
      const date = document.getElementById('task-date').value || selectedDate;
      const categoryId = document.getElementById('task-category').value;
      const priority = document.getElementById('task-priority').value;

      if (!title) return;

      if (id) {
        const existing = state.tasks.find(t => t.id === id);
        if (existing) {
          existing.title = title;
          existing.date = date;
          existing.categoryId = categoryId;
          existing.priority = priority;
        }
      } else {
        state.tasks.push({
          id: uid('task'),
          title,
          date,
          categoryId,
          priority,
          done: false
        });
      }

      saveState();
      closeModal('task-modal');
      renderAll();
      showToast(id ? 'Задача обновлена' : 'Задача добавлена');
    });

    // Переключение типа периодичности привычки
    document.getElementById('habit-freq-type')?.addEventListener('change', (e) => {
      updateHabitFreqVisibility(e.target.value);
    });

    // Сохранение привычки
    document.getElementById('habit-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('habit-id').value;
      const title = document.getElementById('habit-title').value.trim();
      const categoryId = document.getElementById('habit-category').value;
      const freqType = document.getElementById('habit-freq-type').value;
      const weeklyCount = Math.min(7, Math.max(1, Number(document.getElementById('habit-weekly-count').value) || 3));
      const days = Array.from(document.querySelectorAll('#habit-days-picker input:checked')).map(cb => Number(cb.value));

      if (!title) return;

      if (id) {
        const existing = state.habits.find(h => h.id === id);
        if (existing) {
          existing.title = title;
          existing.categoryId = categoryId;
          existing.freqType = freqType;
          existing.days = days;
          existing.weeklyCount = weeklyCount;
        }
      } else {
        state.habits.push({
          id: uid('habit'),
          title,
          categoryId,
          freqType,
          days,
          weeklyCount,
          createdAt: getTodayStr(),
          logs: {}
        });
      }

      saveState();
      closeModal('habit-modal');
      renderAll();
      showToast(id ? 'Привычка обновлена' : 'Привычка создана');
    });

    // Вечерний чек-ин
    document.querySelectorAll('.mood-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mood = Number(btn.getAttribute('data-mood'));
        if (!state.checkins[selectedDate]) state.checkins[selectedDate] = { mood: 0, note: '' };
        state.checkins[selectedDate].mood = mood;
        saveState();
        renderOverviewScreen();
      });
    });

    document.getElementById('save-checkin-btn')?.addEventListener('click', () => {
      const note = document.getElementById('checkin-note')?.value.trim() || '';
      if (!state.checkins[selectedDate]) state.checkins[selectedDate] = { mood: 0, note: '' };
      state.checkins[selectedDate].note = note;
      saveState();
      showToast('Итоги дня сохранены');
    });

    // Переключатель диапазона графиков (7 / 30 дней)
    document.querySelectorAll('[data-chart-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-chart-range]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        chartRange = Number(btn.getAttribute('data-chart-range'));
        renderOverviewScreen();
      });
    });

    // Переключатель диапазона ИИ-отчёта (7 / 30 дней)
    document.querySelectorAll('[data-report-range]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-report-range]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        reportRange = Number(btn.getAttribute('data-report-range'));
      });
    });

    // Копирование отчёта для ИИ-наставника
    document.getElementById('copy-ai-report-btn')?.addEventListener('click', async () => {
      const text = generateAIReport(reportRange);
      const preview = document.getElementById('ai-report-preview');
      if (preview) {
        preview.value = text;
        preview.style.display = 'block';
      }
      try {
        await navigator.clipboard.writeText(text);
        showToast(`Отчёт за ${reportRange} дн. скопирован в буфер!`);
      } catch (err) {
        if (preview) {
          preview.select();
          document.execCommand('copy');
          showToast(`Отчёт за ${reportRange} дн. скопирован!`);
        }
      }
    });

    // Добавление новой сферы жизни
    document.getElementById('add-category-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const nameInput = document.getElementById('new-cat-name');
      const colorInput = document.getElementById('new-cat-color');
      const name = nameInput?.value.trim();
      const color = colorInput?.value || '#3b82f6';
      if (!name) return;

      state.categories.push({ id: uid('cat'), name, color });
      if (nameInput) nameInput.value = '';
      saveState();
      renderAll();
      showToast('Сфера жизни добавлена');
    });

    // Экспорт JSON-бэкапа
    document.getElementById('export-json-btn')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lifeos-backup-${getTodayStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Файл резервной копии скачан');
    });

    // Импорт JSON-бэкапа
    document.getElementById('import-json-input')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const imported = JSON.parse(ev.target.result);
          if (!imported || typeof imported !== 'object') throw new Error('Неверный формат');
          state = {
            theme: imported.theme || state.theme,
            categories: Array.isArray(imported.categories) && imported.categories.length ? imported.categories : state.categories,
            tasks: Array.isArray(imported.tasks) ? imported.tasks : [],
            habits: Array.isArray(imported.habits) ? imported.habits : [],
            checkins: imported.checkins && typeof imported.checkins === 'object' ? imported.checkins : {},
            focuses: imported.focuses && typeof imported.focuses === 'object' ? imported.focuses : {}
          };
          saveState();
          renderAll();
          showToast('Данные успешно восстановлены из бэкапа');
        } catch (err) {
          showToast('Ошибка: некорректный JSON-файл');
        }
        e.target.value = '';
      };
      reader.readAsText(file);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    renderAll();
  });
})();
