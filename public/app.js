const addBtn = document.getElementById('add-task-btn');
const columns = document.querySelectorAll('.task-list');
const toast = document.getElementById('toast');

// Elementos del modal
const confirmModal = document.getElementById('confirm-modal');
const confirmMessage = document.getElementById('confirm-message');
const cancelDeleteBtn = document.getElementById('cancel-delete-btn');
const confirmDeleteBtn = document.getElementById('confirm-delete-btn');

const ALLOWED_TRANSITIONS = {
  'todo': 'in-progress',
  'in-progress': 'done'
};

let toastTimer = null;
let pendingDelete = null; // { id, title, resolve }
let activeDrag = null; // { id, fromStatus, card, ghost, startX, startY, moved, hoverColumn }

function showWarning(message) {
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

// Confirmación de borrado
function confirmDeleteTask(taskTitle) {
  return new Promise((resolve) => {
    pendingDelete = { resolve };
    confirmMessage.textContent = `¿Seguro que deseas eliminar "${taskTitle}"?`;
    confirmModal.hidden = false;
  });
}

function closeConfirmModal(result) {
  confirmModal.hidden = true;
  if (pendingDelete) {
    const { resolve } = pendingDelete;
    pendingDelete = null;
    resolve(result);
  }
}

cancelDeleteBtn.addEventListener('click', () => closeConfirmModal(false));
confirmDeleteBtn.addEventListener('click', () => closeConfirmModal(true));

confirmModal.addEventListener('click', (e) => {
  if (e.target === confirmModal) closeConfirmModal(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !confirmModal.hidden) {
    closeConfirmModal(false);
  }
});

async function loadTasks() {
  const res = await fetch('/api/tasks');
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    showWarning(data.error || 'No se pudieron cargar las tareas desde MongoDB.');
    return;
  }
  const tasks = await res.json();
  columns.forEach(col => (col.innerHTML = ''));
  tasks.forEach(renderTask);
}

function clearDragOver() {
  columns.forEach(col => col.classList.remove('drag-over'));
}

async function tryMoveCard(taskId, fromStatus, newStatus, card) {
  if (!card || newStatus === fromStatus) return;

  const nextAllowed = ALLOWED_TRANSITIONS[fromStatus];
  if (newStatus !== nextAllowed) {
    showWarning('Acción no permitida: solo puedes avanzar de "Por hacer" → "En progreso" → "Completado".');
    return;
  }

  const targetColumn = document.getElementById(newStatus);
  const previousColumn = document.getElementById(fromStatus);
  if (!targetColumn || !previousColumn) return;

  targetColumn.appendChild(card);

  const cardsInCol = [...targetColumn.querySelectorAll('.card')];
  const newOrder = cardsInCol.indexOf(card);

  const res = await fetch(`/api/tasks/${taskId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: newStatus, order: newOrder })
  });

  if (!res.ok) {
    previousColumn.appendChild(card);
    const data = await res.json().catch(() => ({}));
    showWarning(data.error || 'Acción no permitida.');
  }
}

// Pointer Events para moviles
function attachPointerDrag(card, getId) {
  card.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest('.delete-btn')) return;
    if (card.classList.contains('editing')) return;

    const id = getId();
    if (!id) return;

    const rect = card.getBoundingClientRect();
    activeDrag = {
      id,
      fromStatus: card.closest('.task-list')?.id || null,
      card,
      ghost: null,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      startX: e.clientX,
      startY: e.clientY,
      width: rect.width,
      moved: false,
      hoverColumn: null
    };
  });
}

document.addEventListener('pointermove', (e) => {
  if (!activeDrag) return;

  const dx = e.clientX - activeDrag.startX;
  const dy = e.clientY - activeDrag.startY;

  if (!activeDrag.moved && Math.hypot(dx, dy) < 6) return;

  if (!activeDrag.moved) {
    activeDrag.moved = true;
    activeDrag.card.classList.add('dragging');

    const ghost = activeDrag.card.cloneNode(true);
    ghost.classList.remove('dragging');
    ghost.classList.add('drag-ghost');
    ghost.style.width = `${activeDrag.width}px`;
    document.body.appendChild(ghost);
    activeDrag.ghost = ghost;
  }

  activeDrag.ghost.style.left = `${e.clientX - activeDrag.offsetX}px`;
  activeDrag.ghost.style.top = `${e.clientY - activeDrag.offsetY}px`;

  const elBelow = document.elementFromPoint(e.clientX, e.clientY);
  const colBelow = elBelow?.closest('.task-list') || null;

  clearDragOver();
  if (colBelow) {
    colBelow.classList.add('drag-over');
  }
  activeDrag.hoverColumn = colBelow;
});

async function finishPointerDrag() {
  if (!activeDrag) return;

  const drag = activeDrag;
  activeDrag = null;

  clearDragOver();
  drag.card.classList.remove('dragging');
  if (drag.ghost) drag.ghost.remove();

  if (!drag.moved || !drag.hoverColumn) return;

  await tryMoveCard(drag.id, drag.fromStatus, drag.hoverColumn.id, drag.card);
}

document.addEventListener('pointerup', finishPointerDrag);
document.addEventListener('pointercancel', finishPointerDrag);

function renderTask(task) {
  const card = document.createElement('div');
  card.className = 'card';
  card.dataset.id = task.id;

  const title = document.createElement('span');
  title.className = 'card-title';
  title.textContent = task.title;

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'delete-btn';
  deleteBtn.type = 'button';
  deleteBtn.textContent = '×';
  deleteBtn.title = 'Eliminar tarea';
  deleteBtn.addEventListener('click', () => deleteTask(task.id, title.textContent));

  card.append(title, deleteBtn);
  attachPointerDrag(card, () => task.id);

  document.getElementById(task.status).appendChild(card);
}

addBtn.addEventListener('click', () => {
  const todoCol = document.getElementById('todo');
  if (todoCol.querySelector('.card.editing')) return;

  const card = document.createElement('div');
  card.className = 'card editing';

  const title = document.createElement('span');
  title.className = 'card-title';
  title.contentEditable = 'true';
  title.dataset.placeholder = 'Escribe la tarea...';

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'delete-btn';
  deleteBtn.type = 'button';
  deleteBtn.textContent = '×';
  deleteBtn.title = 'Cancelar';

  let saved = false;

  const cancel = () => {
    if (saved) return;
    saved = true;
    card.remove();
  };

  const commit = async () => {
    if (saved) return;
    const text = title.textContent.trim();
    if (!text) {
      cancel();
      return;
    }

    saved = true;
    title.contentEditable = 'false';
    delete title.dataset.placeholder;
    card.classList.remove('editing');

    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: text })
    });

    if (!res.ok) {
      card.remove();
      showWarning('No se pudo guardar la tarea.');
      return;
    }

    const newTask = await res.json();
    card.dataset.id = newTask.id;
    deleteBtn.title = 'Eliminar tarea';
    deleteBtn.onclick = () => deleteTask(newTask.id, newTask.title);
    attachPointerDrag(card, () => newTask.id);
  };

  deleteBtn.addEventListener('click', cancel);

  title.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      title.blur();
    } else if (e.key === 'Escape') {
      cancel();
    }
  });

  title.addEventListener('blur', commit);

  card.append(title, deleteBtn);
  todoCol.prepend(card);
  title.focus();
});

const themeToggleBtn = document.getElementById('theme-toggle-btn');

function applyTheme(isDark) {
  document.body.classList.toggle('dark-mode', isDark);
  const label = isDark ? 'Activar modo claro' : 'Activar modo noche';
  themeToggleBtn.setAttribute('aria-label', label);
  themeToggleBtn.title = label;
}

// Cargar preferencia guardada
const savedTheme = localStorage.getItem('theme');
applyTheme(savedTheme === 'dark');

themeToggleBtn.addEventListener('click', () => {
  const isDark = !document.body.classList.contains('dark-mode');
  applyTheme(isDark);
  localStorage.setItem('theme', isDark ? 'dark' : 'light');
});


async function deleteTask(id, taskTitle = 'esta tarea') {
  const confirmed = await confirmDeleteTask(taskTitle);
  if (!confirmed) return;

  const res = await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    showWarning('No se pudo eliminar la tarea.');
    return;
  }

  const card = document.querySelector(`.card[data-id="${id}"]`);
  if (card) card.remove();
}

loadTasks();
