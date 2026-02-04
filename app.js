
// Import Firebase modules
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, updateProfile } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js';
import { getFirestore, collection, addDoc, getDocs, getDoc, doc, setDoc, updateDoc, deleteDoc, query, orderBy, onSnapshot, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js';

// Firebase Configuration
const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "YOUR_API_KEY",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "YOUR_AUTH_DOMAIN",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "YOUR_PROJECT_ID",
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "YOUR_STORAGE_BUCKET",
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "YOUR_MESSAGING_SENDER_ID",
    appId: import.meta.env.VITE_FIREBASE_APP_ID || "YOUR_APP_ID"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Admin user IDs - Load from environment or use defaults
const ADMIN_USERS = import.meta.env.VITE_ADMIN_USERS
  ? import.meta.env.VITE_ADMIN_USERS.split(",").map((email) => email.trim())
  : ["uernstzen2298@gmail.com"];

// Admin UIDs - Will be populated after checking the users
const ADMIN_UIDS = [];

// Current page detection
const currentPage = window.location.pathname.split('/').pop() || 'roster.html';

// ==================== UTILITY FUNCTIONS ====================

// Show error message
function showError(elementId, message) {
    const errorElement = document.getElementById(elementId);
    if (errorElement) {
        errorElement.textContent = message;
        errorElement.style.display = 'block';
        setTimeout(() => {
            errorElement.style.display = 'none';
        }, 5000);
    }
}

// Show success message
function showSuccess(elementId, message) {
    const successElement = document.getElementById(elementId);
    if (successElement) {
        successElement.textContent = message;
        successElement.style.display = 'block';
        setTimeout(() => {
            successElement.style.display = 'none';
        }, 3000);
    }
}

function isUserAdmin(email) {
    return ADMIN_USERS.includes(email);
}

// ==================== AUTH STATE MANAGEMENT ====================

onAuthStateChanged(auth, (user) => {
    if (currentPage === 'index.html' || currentPage === 'signup.html') {
        if (user) {
            window.location.href = 'roster.html';
        }
    } else if (currentPage === 'roster.html' || currentPage === '') {
        if (!user) {
            window.location.href = 'index.html';
        } else {
            initializeRosterPage(user);
        }
    }
});

// ==================== LOGIN PAGE ====================
if (currentPage === 'index.html') {
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('email').value;
            const password = document.getElementById('password').value;

            try {
                await signInWithEmailAndPassword(auth, email, password);
                window.location.href = 'roster.html';
            } catch (error) {
                showError('errorMsg', error.message);
            }
        });
    }
}

// ==================== SIGNUP PAGE ====================
if (currentPage === 'signup.html') {
    const signupForm = document.getElementById('signupForm');
    if (signupForm) {
        signupForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('username').value;
            const email = document.getElementById('email').value;
            const password = document.getElementById('password').value;

            try {
                const userCredential = await createUserWithEmailAndPassword(auth, email, password);
                const user = userCredential.user;

                // Store user profile in Firestore
                await setDoc(doc(db, 'users', user.uid), {
                    username: username,
                    email: email,
                    createdAt: serverTimestamp()
                });

                // Update display name
                await updateProfile(user, {
                    displayName: username
                });

                window.location.href = 'roster.html';
            } catch (error) {
                showError('errorMsg', error.message);
            }
        });
    }
}

// ==================== ROSTER PAGE ====================
let currentUser = null;
let isAdmin = false;
let editingEntryId = null;
let allRosterEntries = []; // Store all entries for filtering
let filterStartTime = null;
let filterEndTime = null;

function initializeRosterPage(user) {
    currentUser = user;
    isAdmin = isUserAdmin(user.email);

    // Display user info
    const userDisplay = document.getElementById('userDisplay');
    if (userDisplay) {
        getDoc(doc(db, 'users', user.uid)).then(docSnap => {
            if (docSnap.exists()) {
                const username = docSnap.data().username;
                userDisplay.textContent = `${username} ${isAdmin ? '(Admin)' : ''}`;
            } else {
                userDisplay.textContent = user.email;
            }
        }).catch(error => {
            console.error('Error fetching user data:', error);
            userDisplay.textContent = user.email;
        });
    }

    // Logout button
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            try {
                await signOut(auth);
                window.location.href = 'index.html';
            } catch (error) {
                console.error('Logout error:', error);
            }
        });
    }

    // Roster form submission
    const rosterForm = document.getElementById('rosterForm');
    if (rosterForm) {
        rosterForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await addRosterEntry();
        });
    }

    // Edit form submission
    const editForm = document.getElementById('editForm');
    if (editForm) {
        editForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await updateRosterEntry();
        });
    }

    // Close modal
    const closeModal = document.getElementById('closeModal');
    if (closeModal) {
        closeModal.addEventListener('click', () => {
            document.getElementById('editModal').style.display = 'none';
        });
    }

    // Close modal on outside click
    window.addEventListener('click', (e) => {
        const modal = document.getElementById('editModal');
        if (e.target === modal) {
            modal.style.display = 'none';
        }
    });

    // Load roster entries
    loadRosterEntries();

    // Filter buttons
    const applyFilterBtn = document.getElementById('applyFilterBtn');
    const clearFilterBtn = document.getElementById('clearFilterBtn');
    const copyBtn = document.getElementById('copyBtn');

    if (applyFilterBtn) {
        applyFilterBtn.addEventListener('click', applyTimeFilter);
    }

    if (clearFilterBtn) {
        clearFilterBtn.addEventListener('click', clearTimeFilter);
    }

    if (copyBtn) {
        copyBtn.addEventListener('click', copyFilteredEntries);
    }
}

async function addRosterEntry() {
    const username = document.getElementById('rosterUsername').value;
    const address = document.getElementById('rosterAddress').value;
    const startTime = document.getElementById('rosterStart').value;
    const endTime = document.getElementById('rosterEnd').value;

    if (!username || !address || !startTime || !endTime) {
        showError('formError', 'Please fill in all fields');
        return;
    }

    try {
        await addDoc(collection(db, 'roster'), {
            username: username,
            address: address,
            startTime: startTime,
            endTime: endTime,
            createdBy: currentUser.uid,
            createdByEmail: currentUser.email,
            createdAt: serverTimestamp()
        });

        showSuccess('formSuccess', 'Roster entry added successfully!');
        document.getElementById('rosterForm').reset();
    } catch (error) {
        showError('formError', 'Error adding entry: ' + error.message);
    }
}

function loadRosterEntries() {
    const rosterQuery = query(
        collection(db, 'roster'),
        orderBy('createdAt', 'desc')
    );

    onSnapshot(rosterQuery, (snapshot) => {
        const tbody = document.getElementById('rosterTableBody');
        if (!tbody) return;

        // Store all entries
        allRosterEntries = [];
        
        snapshot.forEach((docSnapshot) => {
            const data = docSnapshot.data();
            allRosterEntries.push({
                id: docSnapshot.id,
                ...data
            });
        });

        // Display entries (filtered or all)
        displayRosterEntries();
    }, (error) => {
        console.error('Error loading roster entries:', error);
        const tbody = document.getElementById('rosterTableBody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: red;">Error loading entries. Please check console.</td></tr>';
        }
    });
}

function displayRosterEntries() {
    const tbody = document.getElementById('rosterTableBody');
    if (!tbody) return;

    tbody.innerHTML = '';

    // Filter entries if time filter is active
    let entriesToDisplay = allRosterEntries;
    
    if (filterStartTime && filterEndTime) {
        entriesToDisplay = allRosterEntries.filter(entry => {
            const entryStart = entry.startTime;
            const entryEnd = entry.endTime;
            
            console.log(`Checking entry: ${entry.username} (${entryStart} - ${entryEnd}) against filter (${filterStartTime} - ${filterEndTime})`);
            
            // Show entries where start time OR end time is within the filter range
            const startInRange = entryStart >= filterStartTime && entryStart <= filterEndTime;
            const endInRange = entryEnd >= filterStartTime && entryEnd <= filterEndTime;
            const matches = startInRange || endInRange;
            
            console.log(`Start in range: ${startInRange}, End in range: ${endInRange}, Matches: ${matches}`);
            
            return matches;
        });
        
        console.log(`Filtered ${entriesToDisplay.length} entries from ${allRosterEntries.length} total`);
    }

    if (entriesToDisplay.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center;">No roster entries found</td></tr>';
        return;
    }

    entriesToDisplay.forEach((entry) => {
        const row = document.createElement('tr');

        // Check if current user can edit this entry
        const canEdit = isAdmin || (entry.createdBy === currentUser.uid);

        row.innerHTML = `
            <td>${entry.username}</td>
            <td>
                <button class="share-btn" data-address="${entry.address || ''}" title="Share address">
                    🏚️
                </button>
            </td>
            <td>${entry.startTime}</td>
            <td>${entry.endTime}</td>
            <td>
                <div class="action-btns">
                    ${canEdit ? `
                        <button class="edit-btn" data-id="${entry.id}">Edit</button>
                        <button class="delete-btn" data-id="${entry.id}">Delete</button>
                    ` : '<span style="color: #999;">No access</span>'}
                </div>
            </td>
        `;

        // Add event listener to share button
        const shareBtn = row.querySelector('.share-btn');
        if (shareBtn) {
            shareBtn.addEventListener('click', () => shareAddress(entry.address));
        }

        // Add event listeners to edit/delete buttons
        if (canEdit) {
            const editBtn = row.querySelector('.edit-btn');
            const deleteBtn = row.querySelector('.delete-btn');
            
            if (editBtn) {
                editBtn.addEventListener('click', () => openEditModal(entry.id, entry));
            }
            if (deleteBtn) {
                deleteBtn.addEventListener('click', () => deleteEntry(entry.id, entry));
            }
        }

        tbody.appendChild(row);
    });
}

function applyTimeFilter() {
    const startTimeInput = document.getElementById('filterStartTime');
    const endTimeInput = document.getElementById('filterEndTime');

    if (!startTimeInput.value || !endTimeInput.value) {
        showError('formError', 'Please select both start and end times');
        return;
    }

    filterStartTime = startTimeInput.value;
    filterEndTime = endTimeInput.value;

    console.log('Filter applied:', filterStartTime, 'to', filterEndTime);
    console.log('All entries:', allRosterEntries);

    displayRosterEntries();
    showSuccess('formSuccess', 'Filter applied');
}

function clearTimeFilter() {
    filterStartTime = null;
    filterEndTime = null;

    document.getElementById('filterStartTime').value = '';
    document.getElementById('filterEndTime').value = '';

    displayRosterEntries();
    showSuccess('formSuccess', 'Filter cleared');
}

function copyFilteredEntries() {
    // Get currently displayed entries
    let entriesToCopy = allRosterEntries;
    
    if (filterStartTime && filterEndTime) {
        entriesToCopy = allRosterEntries.filter(entry => {
            const entryStart = entry.startTime;
            const entryEnd = entry.endTime;
            
            // Show entries where start time OR end time is within the filter range
            const startInRange = entryStart >= filterStartTime && entryStart <= filterEndTime;
            const endInRange = entryEnd >= filterStartTime && entryEnd <= filterEndTime;
            return startInRange || endInRange;
        });
    }

    if (entriesToCopy.length === 0) {
        showError('formError', 'No entries to copy');
        return;
    }

    // Format entries for copying (username, start time, end time)
    const textToCopy = entriesToCopy.map(entry => {
        return `${entry.username}\t${entry.startTime}\t${entry.endTime}`;
    }).join('\n');

    // Copy to clipboard
    navigator.clipboard.writeText(textToCopy).then(() => {
        showCopyNotification();
    }).catch(err => {
        console.error('Failed to copy:', err);
        showError('formError', 'Failed to copy to clipboard');
    });
}

function showCopyNotification() {
    const notification = document.getElementById('copyNotification');
    if (notification) {
        notification.style.display = 'block';
        setTimeout(() => {
            notification.style.display = 'none';
        }, 2000);
    }
}

// ==================== SHARE ADDRESS ====================

async function shareAddress(address) {
    if (!address) {
        showError('formError', 'No address to share');
        return;
    }

    // Check if Web Share API is available
    if (navigator.share) {
        try {
            await navigator.share({
                title: 'Address',
                text: address
            });
            console.log('Address shared successfully');
        } catch (error) {
            // User cancelled or error occurred
            if (error.name !== 'AbortError') {
                console.log('Error sharing:', error);
                // Fallback to copy to clipboard
                copyToClipboard(address);
            }
        }
    } else {
        // Fallback: copy to clipboard
        copyToClipboard(address);
    }
}

function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
            .then(() => {
                showSuccess('formSuccess', 'Address copied to clipboard!');
            })
            .catch((error) => {
                console.error('Failed to copy:', error);
                // Fallback for older browsers
                fallbackCopyToClipboard(text);
            });
    } else {
        fallbackCopyToClipboard(text);
    }
}

function fallbackCopyToClipboard(text) {
    // Create a temporary textarea element
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.top = '0';
    textArea.style.left = '0';
    textArea.style.width = '2em';
    textArea.style.height = '2em';
    textArea.style.padding = '0';
    textArea.style.border = 'none';
    textArea.style.outline = 'none';
    textArea.style.boxShadow = 'none';
    textArea.style.background = 'transparent';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    try {
        const successful = document.execCommand('copy');
        if (successful) {
            showSuccess('formSuccess', 'Address copied to clipboard!');
        } else {
            showError('formError', 'Failed to copy address');
        }
    } catch (err) {
        console.error('Fallback copy failed:', err);
        showError('formError', 'Failed to copy address');
    }
    
    document.body.removeChild(textArea);
}

async function openEditModal(entryId, entryData = null) {
    editingEntryId = entryId;

    try {
        let data = entryData;
        
        // If data wasn't passed, fetch it
        if (!data) {
            const docRef = doc(db, 'roster', entryId);
            const docSnap = await getDoc(docRef);
            
            if (!docSnap.exists()) {
                showError('formError', 'Entry not found');
                return;
            }
            data = docSnap.data();
        }

        // Check permissions - Admin can edit all, users can only edit their own
        if (!isAdmin && data.createdBy !== currentUser.uid) {
            showError('formError', 'You do not have permission to edit this entry');
            return;
        }

        // Populate form
        document.getElementById('editUsername').value = data.username;
        document.getElementById('editAddress').value = data.address || '';
        document.getElementById('editStart').value = data.startTime;
        document.getElementById('editEnd').value = data.endTime;

        // Show modal
        document.getElementById('editModal').style.display = 'block';
    } catch (error) {
        showError('formError', 'Error loading entry: ' + error.message);
    }
}

async function updateRosterEntry() {
    const username = document.getElementById('editUsername').value;
    const address = document.getElementById('editAddress').value;
    const startTime = document.getElementById('editStart').value;
    const endTime = document.getElementById('editEnd').value;

    if (!username || !address || !startTime || !endTime) {
        showError('modalError', 'Please fill in all fields');
        return;
    }

    try {
        const docRef = doc(db, 'roster', editingEntryId);
        await updateDoc(docRef, {
            username: username,
            address: address,
            startTime: startTime,
            endTime: endTime,
            updatedAt: serverTimestamp()
        });

        document.getElementById('editModal').style.display = 'none';
        showSuccess('formSuccess', 'Entry updated successfully!');
    } catch (error) {
        showError('modalError', 'Error updating entry: ' + error.message);
    }
}

async function deleteEntry(entryId, entryData = null) {
    if (!confirm('Are you sure you want to delete this entry?')) {
        return;
    }

    try {
        let data = entryData;
        
        // If data wasn't passed, fetch it
        if (!data) {
            const docRef = doc(db, 'roster', entryId);
            const docSnap = await getDoc(docRef);
            
            if (!docSnap.exists()) {
                showError('formError', 'Entry not found');
                return;
            }
            data = docSnap.data();
        }

        // Check permissions - Admin can delete all, users can only delete their own
        if (!isAdmin && data.createdBy !== currentUser.uid) {
            showError('formError', 'You do not have permission to delete this entry');
            return;
        }

        const docRef = doc(db, 'roster', entryId);
        await deleteDoc(docRef);
        showSuccess('formSuccess', 'Entry deleted successfully!');
    } catch (error) {
        showError('formError', 'Error deleting entry: ' + error.message);
    }
}