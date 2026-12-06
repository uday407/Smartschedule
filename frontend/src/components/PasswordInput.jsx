import React, { useState } from 'react';

export default function PasswordInput({ className = 'input-base', style, ...props }) {
    const [visible, setVisible] = useState(false);

    return (
        <div className="pwd-wrap" style={style}>
            <input
                {...props}
                type={visible ? 'text' : 'password'}
                className={className}
            />
            <button
                type="button"
                className="pwd-toggle-btn"
                onClick={() => setVisible((v) => !v)}
                aria-label={visible ? 'Hide password' : 'Show password'}
                title={visible ? 'Hide password' : 'Show password'}
            >
                {visible ? '🙈' : '👁️'}
            </button>
        </div>
    );
}
