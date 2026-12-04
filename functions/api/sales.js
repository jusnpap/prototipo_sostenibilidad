export async function onRequestPost(context) {
    try {
        const data = await context.request.json();
        const items = data.items;
        const paymentMethod = data.payment_method || 'Efectivo';

        if (!Array.isArray(items) || items.length === 0) {
            return new Response(JSON.stringify({ error: 'Agrega al menos un producto.' }), { status: 400 });
        }
        if (!['Efectivo', 'Transferencia', 'Fiado'].includes(paymentMethod)) {
            return new Response(JSON.stringify({ error: 'Método de pago no válido.' }), { status: 400 });
        }
        const customerName = String(data.customer_name || '').trim();
        if (paymentMethod === 'Fiado' && (customerName.length < 2 || customerName.length > 100)) {
            return new Response(JSON.stringify({ error: 'Escribe el nombre del cliente para registrar el fiado.' }), { status: 400 });
        }
        const dueDate = String(data.due_date || '');
        if (dueDate) {
            const parsedDueDate = new Date(`${dueDate}T00:00:00.000Z`);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || Number.isNaN(parsedDueDate.getTime()) || parsedDueDate.toISOString().slice(0, 10) !== dueDate) {
                return new Response(JSON.stringify({ error: 'La fecha de vencimiento no es válida.' }), { status: 400 });
            }
        }

        const products = JSON.parse(await context.env.POS_KV.get('PRODUCTS_DATA') || '[]');
        const sales = JSON.parse(await context.env.POS_KV.get('SALES_DATA') || '[]');
        const cashFlow = JSON.parse(await context.env.POS_KV.get('CASH_FLOW_DATA') || '[]');
        const quantities = new Map();
        for (const item of items) {
            const quantity = Number(item.quantity);
            const productId = String(item.product_id || '');
            if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
                return new Response(JSON.stringify({ error: 'Hay productos o cantidades no válidas en la venta.' }), { status: 400 });
            }
            quantities.set(productId, (quantities.get(productId) || 0) + quantity);
        }

        const saleItems = [];
        for (const [productId, quantity] of quantities) {
            const product = products.find(entry => entry.id === productId);
            if (!product || !Number.isFinite(Number(product.sale_price)) || Number(product.sale_price) < 0) {
                return new Response(JSON.stringify({ error: 'Hay productos no válidos en la venta.' }), { status: 400 });
            }
            if (product.stock < quantity) {
                return new Response(JSON.stringify({ error: `No hay suficiente inventario de ${product.name}.` }), { status: 409 });
            }

            saleItems.push({
                product_id: product.id,
                name: product.name,
                price: Number(product.sale_price),
                quantity
            });
        }

        const totalAmount = Math.round(saleItems.reduce((sum, item) => sum + (item.price * item.quantity), 0) * 100) / 100;
        const saleId = crypto.randomUUID();
        const createdAt = new Date().toISOString();
        for (const item of saleItems) {
            products.find(product => product.id === item.product_id).stock -= item.quantity;
        }

        sales.push({
            id: saleId,
            total_amount: totalAmount,
            created_at: createdAt,
            items: saleItems,
            payment_method: paymentMethod,
            cashier: context.data.user.name
        });

        const writes = [
            context.env.POS_KV.put('PRODUCTS_DATA', JSON.stringify(products)),
            context.env.POS_KV.put('SALES_DATA', JSON.stringify(sales))
        ];

        if (paymentMethod === 'Fiado') {
            const credits = JSON.parse(await context.env.POS_KV.get('CREDIT_DATA') || '[]');
            credits.push({
                id: saleId,
                sale_id: saleId,
                customer_name: customerName.slice(0, 100),
                phone: String(data.customer_phone || '').trim().slice(0, 40),
                notes: String(data.notes || '').trim().slice(0, 500),
                items: saleItems,
                total_amount: totalAmount,
                paid_amount: 0,
                balance: totalAmount,
                created_at: createdAt,
                due_date: dueDate,
                created_by: context.data.user.name,
                payments: []
            });
            writes.push(context.env.POS_KV.put('CREDIT_DATA', JSON.stringify(credits)));
        } else {
            cashFlow.push({
                id: saleId,
                transaction_type: 'IN',
                amount: totalAmount,
                reason: `Venta #${saleId} (${paymentMethod})`,
                created_at: createdAt
            });
            writes.push(context.env.POS_KV.put('CASH_FLOW_DATA', JSON.stringify(cashFlow)));
        }

        await Promise.all(writes);
        return new Response(JSON.stringify({ message: 'Venta procesada', sale_id: saleId }), {
            status: 201,
            headers: { 'Content-Type': 'application/json' }
        });
    } catch (error) {
        console.error('Error al procesar venta:', error);
        return new Response(JSON.stringify({ error: 'No se pudo procesar la venta.' }), { status: 500 });
    }
}
