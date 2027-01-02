(() => {
    const history = [];
    let sending = false;

    function renderMessage(role, content, pending = false) {
        const container = document.getElementById('supportMessages');
        const hint = container.querySelector('.support-hint');
        if (hint) hint.remove();
        const item = document.createElement('div');
        item.className = 'support-message ' + role + (pending ? ' pending' : '');
        item.textContent = content;
        container.appendChild(item);
        container.scrollTop = container.scrollHeight;
        return item;
    }

    window.handleSupportKey = function(event) {
        if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            window.sendSupportMessage();
        }
    };

    window.sendSupportMessage = async function() {
        if (sending) return;
        const input = document.getElementById('supportInput');
        const button = document.getElementById('supportSend');
        const text = input.value.trim();
        if (!text) return;
        input.value = '';
        renderMessage('user', text);
        history.push({ role: 'user', content: text });
        if (history.length > 8) history.splice(0, history.length - 8);
        sending = true;
        button.disabled = true;
        const pending = renderMessage('assistant', 'Думаю над ответом…', true);
        try {
            const response = await fetch('/api/support/chat', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ messages: history })
            });
            const data = await response.json().catch(() => ({}));
            pending.remove();
            if (!response.ok) throw new Error(data.error || 'Не удалось получить ответ.');
            history.push({ role: 'assistant', content: data.answer });
            if (history.length > 8) history.splice(0, history.length - 8);
            renderMessage('assistant', data.answer);
        } catch (error) {
            pending.remove();
            renderMessage('assistant', error.message || 'Произошла ошибка. Попробуй ещё раз.');
            history.pop();
        } finally {
            sending = false;
            button.disabled = false;
            input.focus();
        }
    };
})();