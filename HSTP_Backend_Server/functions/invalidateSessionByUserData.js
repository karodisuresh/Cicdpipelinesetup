const { databaseLogger } = require('../Controller/logger');
const { sessionStore } = require('../models/database-session-store');

// Function to invalidate (delete) sessions based on user_id
async function invalidateSessionsByUserId(userUniqueId) {
    const invalidateSessionsQuery = 'DELETE FROM sessions WHERE data LIKE ?';
    const dataPattern = `%id":${userUniqueId}%`

    // Assuming your session store has a 'query' method
    await sessionStore.query(invalidateSessionsQuery, [dataPattern],(err,results)=>{
        if (err) {
           console.log('Error in deleting session :',userUniqueId); 
           databaseLogger.error(`Error Deleting Session !!! :${userUniqueId},${err}`,{userUniqueId, err} )
        } else {
            console.log("Session deleted successfully !!!: ", userUniqueId);
            databaseLogger.warn(`Sessions deleted for user : ${userUniqueId}`,{userUniqueId})
        }
    });
}

module.exports = invalidateSessionsByUserId
