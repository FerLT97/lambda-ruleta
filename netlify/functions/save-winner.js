// /.netlify/functions/save-winner.js
// Guardar ganador en HubSpot y marcar como participó

exports.handler = async (event, context) => {
    // Configurar CORS
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Content-Type': 'application/json'
    };

    // Manejar preflight OPTIONS request
    if (event.httpMethod === 'OPTIONS') {
        return {
            statusCode: 200,
            headers,
            body: ''
        };
    }

    // Solo permitir POST requests
    if (event.httpMethod !== 'POST') {
        return {
            statusCode: 405,
            headers,
            body: JSON.stringify({ error: 'Method not allowed' })
        };
    }

    try {
        console.log('💾 Guardando ganador en HubSpot...');

        // Obtener datos del request body
        const { email, prize, firstname, lastname, ip } = JSON.parse(event.body);

        // Validar datos requeridos
        if (!email || !prize) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ 
                    success: false,
                    error: 'Email y premio son requeridos'
                })
            };
        }

        // Obtener access token de variables de entorno
        const HUBSPOT_ACCESS_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN;
        
        if (!HUBSPOT_ACCESS_TOKEN) {
            console.error('❌ HubSpot access token no configurado');
            return {
                statusCode: 500,
                headers,
                body: JSON.stringify({ 
                    success: false,
                    error: 'Configuración de servidor incompleta'
                })
            };
        }

        // 1. Primero buscar si el contacto ya existe
        const searchUrl = 'https://api.hubapi.com/crm/v3/objects/contacts/search';
        
        const searchResponse = await fetch(searchUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                filterGroups: [{
                    filters: [{
                        propertyName: 'email',
                        operator: 'EQ',
                        value: email.toLowerCase().trim()
                    }]
                }],
                properties: ['email', 'participo_ruleta_poli', 'firstname', 'lastname'],
                limit: 1
            })
        });

        if (!searchResponse.ok) {
            throw new Error(`Error buscando contacto en HubSpot: ${searchResponse.status}`);
        }

        const searchData = await searchResponse.json();
        const existingContacts = searchData.results;
        
        let contactId;
        let operationType;

        // ⭐ VERIFICACIÓN DE SEGURIDAD: Doble check antes de guardar
        if (existingContacts.length > 0) {
            const existingContact = existingContacts[0];
            
            // Si ya participó, NO permitir guardar nuevo premio
            if (existingContact.properties.participo_ruleta_poli === 'true') {
                console.error('🚨 INTENTO DE PARTICIPACIÓN MÚLTIPLE DETECTADO');
                return {
                    statusCode: 400,
                    headers,
                    body: JSON.stringify({
                        success: false,
                        error: 'Este contacto ya participó anteriormente',
                        securityAlert: true,
                        message: 'Intento de participación múltiple bloqueado'
                    })
                };
            }
            
            contactId = existingContact.id;
            operationType = 'updated';
        } else {
            operationType = 'created';
        }

        // Preparar propiedades del contacto
        const contactProperties = {
            email: email.toLowerCase().trim(),
            premio_poli_ruleta: prize,
            participo_ruleta_poli: 'true', // ⭐ MARCAR COMO PARTICIPÓ
            fecha_premio_poli: new Date().toISOString().split('T')[0], // Solo fecha YYYY-MM-DD
            estado_ruleta: 'ganador',
            ip_ultimo_intento: ip || 'unknown',
            webhook_trigger: 'prize_won' // Para disparar workflows
        };

        // Agregar nombre solo si se proporcionó
        if (firstname && firstname.trim() !== '') {
            contactProperties.firstname = firstname.trim();
        }
        if (lastname && lastname.trim() !== '') {
            contactProperties.lastname = lastname.trim();
        }

        if (contactId) {
            // 2a. ACTUALIZAR contacto existente
            console.log(`📝 Actualizando contacto existente: ${contactId}`);
            
            const updateUrl = `https://api.hubapi.com/crm/v3/objects/contacts/${contactId}`;
            
            const updateResponse = await fetch(updateUrl, {
                method: 'PATCH',
                headers: {
                    'Authorization': `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    properties: contactProperties
                })
            });

            if (!updateResponse.ok) {
                const errorText = await updateResponse.text();
                throw new Error(`Error actualizando contacto: ${updateResponse.status} - ${errorText}`);
            }

            console.log('✅ Contacto actualizado y marcado como participó');

        } else {
            // 2b. CREAR nuevo contacto
            console.log('👤 Creando nuevo contacto');
            
            const createUrl = 'https://api.hubapi.com/crm/v3/objects/contacts';
            
            const createResponse = await fetch(createUrl, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    properties: {
                        ...contactProperties,
                        lifecyclestage: 'lead' // Solo para contactos nuevos
                    }
                })
            });

            if (!createResponse.ok) {
                const errorText = await createResponse.text();
                throw new Error(`Error creando contacto: ${createResponse.status} - ${errorText}`);
            }

            const createData = await createResponse.json();
            contactId = createData.id;
            console.log('✅ Nuevo contacto creado y marcado como participó');
        }

        // 3. Respuesta exitosa
        console.log(`🎉 Ganador guardado: ${email} - Premio: ${prize}`);
        console.log(`🔒 Marcado como participó: participo_ruleta_poli = true`);
        
        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                success: true,
                contactId: contactId,
                operation: operationType,
                email: email,
                prize: prize,
                participated: true, // ⭐ Confirmación de participación marcada
                securityStatus: 'protected',
                message: `Ganador ${operationType} exitosamente y protegido contra participación múltiple`
            })
        };

    } catch (error) {
        console.error('❌ Error en save-winner function:', error);
        
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({
                success: false,
                error: error.message,
                message: 'Error guardando ganador en HubSpot'
            })
        };
    }
};