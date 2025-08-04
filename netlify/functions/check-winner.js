// /.netlify/functions/check-winner.js
// Función para verificar si un email ya ganó un premio en HubSpot

exports.handler = async (event, context) => {
    // Configurar CORS para permitir requests desde tu dominio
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
        console.log('🔍 Verificando ganador en HubSpot...');

        // Obtener email del request body
        const { email } = JSON.parse(event.body);
        
        if (!email) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ 
                    error: 'Email es requerido',
                    canPlay: true // fail-safe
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
                    error: 'Configuración de servidor incompleta',
                    canPlay: true // fail-safe: permitir jugar si hay error de config
                })
            };
        }

        // Buscar contacto por email en HubSpot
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
                properties: [
                    'email', 
                    'premio_poli_ruleta', 
                    'fecha_premio_poli', 
                    'firstname', 
                    'lastname',
                    'estado_ruleta'
                ],
                limit: 1
            })
        });

        if (!searchResponse.ok) {
            console.error('❌ Error consultando HubSpot API:', searchResponse.status);
            return {
                statusCode: 500,
                headers,
                body: JSON.stringify({ 
                    error: 'Error consultando base de datos',
                    canPlay: true // fail-safe
                })
            };
        }

        const searchData = await searchResponse.json();
        const contacts = searchData.results;

        // Si no existe el contacto, puede participar
        if (contacts.length === 0) {
            console.log('✅ Email no encontrado en HubSpot - puede participar');
            return {
                statusCode: 200,
                headers,
                body: JSON.stringify({
                    hasWon: false,
                    canPlay: true,
                    isNewContact: true,
                    message: 'Email no registrado, puede participar'
                })
            };
        }

        // Contacto existe, verificar si ya tiene premio
        const contact = contacts[0];
        const properties = contact.properties;
        const prize = properties.premio_poli_ruleta;

        // Si ya tiene premio asignado, no puede participar
        if (prize && prize.trim() !== '' && prize !== null && prize !== 'null') {
            console.log(`🚫 Email ya ganó un premio: ${prize}`);
            return {
                statusCode: 200,
                headers,
                body: JSON.stringify({
                    hasWon: true,
                    canPlay: false,
                    prize: prize,
                    date: properties.fecha_premio_poli,
                    contactName: `${properties.firstname || ''} ${properties.lastname || ''}`.trim(),
                    message: 'Este email ya ganó un premio anteriormente'
                })
            };
        }

        // Contacto existe pero sin premio - puede participar
        console.log('✅ Contacto existe pero sin premio - puede participar');
        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                hasWon: false,
                canPlay: true,
                isExistingContact: true,
                contactId: contact.id,
                message: 'Contacto existente sin premio, puede participar'
            })
        };

    } catch (error) {
        console.error('❌ Error en check-winner function:', error);
        
        // Fail-safe: en caso de cualquier error, permitir participar
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({
                hasWon: false,
                canPlay: true,
                error: 'Error en verificación, permitiendo participar',
                message: 'Error del servidor, procediendo con precaución'
            })
        };
    }
};