// @ts-check
/**
 * Class Storage Module
 * 
 * Handles localStorage operations for class data.
 * Manages class maps, class IDs, and class item keys.
 */

import { normalizeEmail, getTeacherEmail } from '../config/api.js';
import { localGetJson, localSetJson, localRemove } from './local.js';

const CLASSES_MAP = 'classes-map';
const LEGACY_CLASSES_MAP = 'classesMap';

/**
 * Generate localStorage key for a class item
 * @param {string} className - Class name
 * @param {string|null} teacherEmail - Teacher email (optional, will fetch if not provided)
 * @returns {string|null} Storage key or null if email unavailable
 */
export function classItemKey(className, teacherEmail = null) {
    const email = teacherEmail || getTeacherEmail();
    if (!email) return null;
    const normEmail = normalizeEmail(email);
    return `teacher:class:${normEmail}:${encodeURIComponent(className)}`;
}

/**
 * Save classes map to localStorage
 * @param {Map<number | string, string>} classesMap - Map of class IDs to names
 */
export function saveClassesMap(classesMap) {
    localSetJson(CLASSES_MAP, Array.from(classesMap.entries()));
}

/**
 * Get stored classes map from localStorage
 * @returns {Map<number | string, string>|null} Classes map or null if not found/error
 */
export function getStoredClassesMap() {
    const stored = localGetJson(CLASSES_MAP, LEGACY_CLASSES_MAP);
    return Array.isArray(stored) ? new Map(stored) : null;
}

/**
 * Get class ID by class name from localStorage
 * @param {string} className - Class name
 * @returns {number|string|null} Class ID (as it was stored) or null if not found
 */
export function getClassIdByNameFromStorage(className) {
    const storedClassesMap = getStoredClassesMap();
    
    if (!storedClassesMap) {
        console.error('No stored classes map found.');
        return null;
    }
    
    for (const [id, name] of storedClassesMap.entries()) {
        if (name.trim() === className.trim()) {
            return id;
        }
    }
    
    console.error('Class ID not found for class name:', className);
    return null;
}

/**
 * Remove a class from the stored classes map by name
 * @param {string} className - Class name
 */
export function removeClassFromStoredMap(className) {
    const storedClassesMap = getStoredClassesMap();
    if (!storedClassesMap) return;

    const target = (className || '').trim();
    if (!target) return;

    let removed = false;
    for (const [id, name] of storedClassesMap.entries()) {
        if ((name || '').trim() === target) {
            storedClassesMap.delete(id);
            removed = true;
            break;
        }
    }

    if (removed) {
        if (storedClassesMap.size === 0) {
            localRemove(CLASSES_MAP, LEGACY_CLASSES_MAP);
        } else {
            saveClassesMap(storedClassesMap);
        }
    }
}