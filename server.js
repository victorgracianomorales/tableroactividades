require('dotenv').config();
const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const Task = require('./models/Task');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/tablero_tareas';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const VALID_STATUSES = ['todo', 'in-progress', 'done'];
const ALLOWED_TRANSITIONS = {
  'todo': 'in-progress',
  'in-progress': 'done'
};

// Asegurando que MongoDB está conectado 
app.use('/api', (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'MongoDB local no está conectado' });
  }
  next();
});

// Obtener todas las tareas
app.get('/api/tasks', async (req, res) => {
  try {
    const tasks = await Task.find().sort({ order: 1, createdAt: 1 });
    res.json(tasks);
  } catch (err) {
    console.error('GET /api/tasks:', err);
    res.status(500).json({ error: 'Error al obtener las tareas' });
  }
});

// Crear tarea en MongoDB
app.post('/api/tasks', async (req, res) => {
  try {
    const title = req.body?.title?.trim();
    if (!title) {
      return res.status(400).json({ error: 'El título es obligatorio' });
    }

    const minTask = await Task.findOne({ status: 'todo' }).sort({ order: 1 });
    const nextOrder = minTask ? minTask.order - 1 : 0;

    const task = await Task.create({
      title,
      status: 'todo',
      order: nextOrder
    });

    res.status(201).json(task);
  } catch (err) {
    console.error('POST /api/tasks:', err);
    res.status(500).json({ error: 'Error al guardar la tarea en MongoDB' });
  }
});

// Actualizar estatus 
app.patch('/api/tasks/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, title, order } = req.body;

    const existing = await Task.findById(id);
    if (!existing) {
      return res.status(404).json({ error: 'Tarea no encontrada' });
    }

    const updates = {};

    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Estado inválido' });
      }
      if (status !== existing.status && ALLOWED_TRANSITIONS[existing.status] !== status) {
        return res.status(400).json({
          error: 'Acción no permitida: el orden debe ser Por hacer → En progreso → Completado.'
        });
      }
      updates.status = status;
    }

    if (title !== undefined) {
      const trimmed = title.trim();
      if (!trimmed) {
        return res.status(400).json({ error: 'El título no puede estar vacío' });
      }
      updates.title = trimmed;
    }

    if (typeof order === 'number') {
      updates.order = order;
    }

    const task = await Task.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true
    });

    res.json(task);
  } catch (err) {
    if (err.name === 'CastError') {
      return res.status(400).json({ error: 'ID inválido' });
    }
    console.error('PATCH /api/tasks/:id:', err);
    res.status(500).json({ error: 'Error al actualizar la tarea' });
  }
});

// Eliminar tarea de MongoDB
app.delete('/api/tasks/:id', async (req, res) => {
  try {
    const deleted = await Task.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Tarea no encontrada' });
    }
    res.status(204).send();
  } catch (err) {
    if (err.name === 'CastError') {
      return res.status(400).json({ error: 'ID inválido' });
    }
    console.error('DELETE /api/tasks/:id:', err);
    res.status(500).json({ error: 'Error al eliminar la tarea' });
  }
});

mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB desconectado');
});

async function start() {
  try {
    await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
    const { host, port, name } = mongoose.connection;
    console.log(`MongoDB conectado en ${host}:${port} -> BD: "${name}", colección: "${Task.collection.name}"`);

    app.listen(PORT, () => {
      console.log(`Servidor corriendo en http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('No se pudo conectar a MongoDB local:', err.message);
    process.exit(1);
  }
}

start();
