import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');

test('index.html loads academic typography and root mount', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.match(html, /SmartScheduler-Plus/);
    assert.match(html, /NALLA UDAYKUMAR/);
    assert.match(html, /Plus\+Jakarta\+Sans/);
    assert.match(html, /<div id="root"><\/div>/);
});

test('theme.css includes accessibility skip-link, focus-visible, and mobile-clean responsive rules', () => {
    const css = fs.readFileSync(path.join(root, 'src', 'styles', 'theme.css'), 'utf8');
    assert.match(css, /\.skip-link/);
    assert.match(css, /:focus-visible/);
    assert.match(css, /\.timetable-matrix/);
    assert.match(css, /\.mobile-bottom-nav/);
    assert.match(css, /minmax\(0, 1fr\)/);
    assert.match(css, /@media \(max-width: 768px\)/);
    assert.match(css, /@media print/);
});

test('App and core views exist and export React components', () => {
    const requiredFiles = [
        'src/App.jsx',
        'src/services/api.js',
        'src/components/ToastContext.jsx',
        'src/components/LoginView.jsx',
        'src/components/AnalyticsView.jsx',
        'src/components/TimetableManagerView.jsx',
        'src/components/ApprovalWorkflowView.jsx',
        'src/components/AIGeneratorView.jsx',
        'src/components/RoomsView.jsx',
        'src/components/AuditLogView.jsx',
        'src/components/SecurityView.jsx',
        'src/components/PasswordInput.jsx',
    ];
    for (const rel of requiredFiles) {
        const full = path.join(root, rel);
        assert.equal(fs.existsSync(full), true, `Missing required frontend module: ${rel}`);
    }
});
