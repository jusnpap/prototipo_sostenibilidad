import { jsonResponse } from '../../lib/auth.js';

export async function onRequestPost(context) {
    try {
        const amount = Number((await context.request.json()).amount);
        if (!Number.isFinite(amount) || amount <= 0) {
            return jsonResponse({ error: 'El abono debe ser mayor que cero.' }, 400);
        }

        const credits = JSON.parse(await context.env.POS_KV.get('CREDIT_DATA') || '[]');
        const credit = credits.find(item => item.id === context.params.id);
        if (!credit) return jsonResponse({ error: 'No se encontró la cuenta por cobrar.' }, 404);
        if (amount > credit.balance) {
            return jsonResponse({ error: 'El abono no puede superar el saldo pendiente.' }, 400);
        }

        const createdAt = new Date().toISOString();
        const payment = {
            id: crypto.randomUUID(),
            amount: Math.round(amount * 100) / 100,
            created_at: createdAt,
            received_by: context.data.user.name
        };
        credit.payments = credit.payments || [];
        credit.payments.push(payment);
        credit.paid_amount = Math.round((credit.paid_amount + payment.amount) * 100) / 100;
        credit.balance = Math.round((credit.total_amount - credit.paid_amount) * 100) / 100;

        const cashFlow = JSON.parse(await context.env.POS_KV.get('CASH_FLOW_DATA') || '[]');
        cashFlow.push({
            id: payment.id,
            transaction_type: 'IN',
            amount: payment.amount,
            reason: `Abono de fiado de ${credit.customer_name}`,
            created_at: createdAt
        });

        const logs = JSON.parse(await context.env.POS_KV.get('AUDIT_LOG_DATA') || '[]');
        logs.push({
            id: payment.id,
            date: createdAt,
            action: `Abono recibido por $${payment.amount.toFixed(2)}`,
            user: context.data.user.name,
            reason: `Cuenta de ${credit.customer_name}; saldo restante $${credit.balance.toFixed(2)}`
        });

        await Promise.all([
            context.env.POS_KV.put('CREDIT_DATA', JSON.stringify(credits)),
            context.env.POS_KV.put('CASH_FLOW_DATA', JSON.stringify(cashFlow)),
            context.env.POS_KV.put('AUDIT_LOG_DATA', JSON.stringify(logs))
        ]);

        return jsonResponse({ credit }, 200);
    } catch (error) {
        console.error('Error al registrar abono:', error);
        return jsonResponse({ error: 'No se pudo registrar el abono.' }, 500);
    }
}
