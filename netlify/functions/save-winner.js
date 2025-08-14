// /.netlify/functions/save-winner.js
// Versión simplificada - solo campos esenciales

exports.handler = async (event, context) => {
    const headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Content-Type': 'application/json'
    };

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }

    if (event.httpMethod !== 'POST') {
        return {
            statusCode: 405,
            headers,
            body: JSON.stringify({ error: 'Method not allowed' })
        };
    }

    try {
        console.log('💾 Guardando ganador en HubSpot (versión simplificada)...');

        const { email, prize, firstname, lastname } = JSON.parse(event.body);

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

        const HUBSPOT_ACCESS_TOKEN = process.env.HUBSPOT_ACCESS_TOKEN;
        
        if (!HUBSPOT_ACCESS_TOKEN) {
            return {
                statusCode: 500,
                headers,
                body: JSON.stringify({ 
                    success: false,
                    error: 'Configuración de servidor incompleta'
                })
            };
        }

        // Buscar contacto existente
        const searchResponse = await fetch(
            'https://api.hubapi.com/crm/v3/objects/contacts/search',
            {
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
                    properties: ['email', 'participo_ruleta_poli'],
                    limit: 1
                })
            }
        );

        if (!searchResponse.ok) {
            throw new Error(`Error buscando contacto: ${searchResponse.status}`);
        }

        const searchData = await searchResponse.json();
        let contactId;
        let operationType;

        // Verificación de seguridad
        if (searchData.results.length > 0) {
            const existingContact = searchData.results[0];
            
            if (existingContact.properties.participo_ruleta_poli === 'true') {
                return {
                    statusCode: 400,
                    headers,
                    body: JSON.stringify({
                        success: false,
                        error: 'Este contacto ya participó anteriormente',
                        securityAlert: true
                    })
                };
            }
            
            contactId = existingContact.id;
            operationType = 'updated';
        } else {
            operationType = 'created';
        }

        // ⭐ SOLO CAMPOS ESENCIALES
        const contactProperties = {
            email: email.toLowerCase().trim(),
            premio_poli_ruleta: prize,
            participo_ruleta_poli: 'true' // Campo principal de control
        };

        // Agregar nombre solo si se proporciona
        if (firstname && firstname.trim() !== '') {
            contactProperties.firstname = firstname.trim();
        }
        if (lastname && lastname.trim() !== '') {
            contactProperties.lastname = lastname.trim();
        }

        if (contactId) {
            // Actualizar contacto existente
            const updateResponse = await fetch(
                `https://api.hubapi.com/crm/v3/objects/contacts/${contactId}`,
                {
                    method: 'PATCH',
                    headers: {
                        'Authorization': `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        properties: contactProperties
                    })
                }
            );

            if (!updateResponse.ok) {
                const errorText = await updateResponse.text();
                throw new Error(`Error actualizando contacto: ${updateResponse.status} - ${errorText}`);
            }

            console.log('✅ Contacto actualizado con campos esenciales');

        } else {
            // Crear nuevo contacto
            const createResponse = await fetch(
                'https://api.hubapi.com/crm/v3/objects/contacts',
                {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${HUBSPOT_ACCESS_TOKEN}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        properties: {
                            ...contactProperties,
                            lifecyclestage: 'lead'
                        }
                    })
                }
            );

            if (!createResponse.ok) {
                const errorText = await createResponse.text();
                throw new Error(`Error creando contacto: ${createResponse.status} - ${errorText}`);
            }

            const createData = await createResponse.json();
            contactId = createData.id;
            console.log('✅ Nuevo contacto creado con campos esenciales');
        }

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({
                success: true,
                contactId: contactId,
                operation: operationType,
                email: email,
                prize: prize,
                participated: true,
                message: `Ganador ${operationType} exitosamente (versión simplificada)`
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
                message: 'Error guardando ganador'
            })
        };
    }
};